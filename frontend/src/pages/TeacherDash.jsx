import React, { useState, useEffect, useRef } from 'react';
import { auth, db } from '../firebase';
import { onAuthStateChanged, signOut, updateEmail, updatePassword } from 'firebase/auth';
import { ref, get, set, onValue, push, update } from 'firebase/database';
import { useNavigate } from 'react-router-dom';

const TeacherDash = () => {
  const navigate = useNavigate();
  const [teacherData, setTeacherData] = useState(null);
  const [status, setStatus] = useState('green');
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('schedule'); 
  const [systemAlert, setSystemAlert] = useState(null);
  const [myLogs, setMyLogs] = useState([]);
  const [mySchedule, setMySchedule] = useState({});
  const [viewClasses, setViewClasses] = useState([]); // Renamed for clarity
  const [subjectAssignments, setSubjectAssignments] = useState({});
  const [isApproved, setIsApproved] = useState(null);
  const [profileForm, setProfileForm] = useState({
    name: '',
    email: '',
    initials: '',
    teachingSemester: 'sem2',
    subjects: '',
    password: ''
  });
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [reminderMessage, setReminderMessage] = useState(null);
  const [notificationPermission, setNotificationPermission] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const reminderLogRef = useRef(new Set());
  const reminderTimerRef = useRef(null);
  
  const [nextClassAlert, setNextClassAlert] = useState(null);

  // --- GET THE ACTUAL REAL-TIME DAY ---
  const getToday = () => {
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const today = days[new Date().getDay()];
    // If it's Sunday, we default the "view" to Monday
    return (today === 'sunday') ? 'monday' : today;
  };
  
  const actualToday = getToday(); // This is the "Lock"
  // Helper to get today's date in "DD/MM/YYYY" format
  const getTodayStr = () => new Date().toLocaleDateString('en-GB');

  // Helper to convert "10:30 am" to total minutes for math comparison
  const parseTimeToMinutes = (timeStr) => {
    if (!timeStr) return 0;
    const parts = timeStr.toLowerCase().split(' ');
    const [hours, minutes] = parts[0].split(':').map(Number);
    const modifier = parts[1];
    let totalHours = hours;
    if (totalHours === 12) totalHours = 0;
    if (modifier === 'pm') totalHours += 12;
    return (totalHours * 60) + minutes;
  };
  const [selectedDay, setSelectedDay] = useState(actualToday);

  useEffect(() => {
    let unsubscribeProfile = null;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        const userRef = ref(db, `users/${user.uid}`);
        unsubscribeProfile = onValue(userRef, (snapshot) => {
          if (snapshot.exists()) {
            const profile = snapshot.val();
            const approvedFlag = profile.approved !== false;
            setIsApproved(approvedFlag);
            setTeacherData(profile);

            if (!approvedFlag) {
              setLoading(false);
              return;
            }

            const statusRef = ref(db, `faculty_status/${profile.initials}`);
            onValue(statusRef, (statSnap) => {
              if (statSnap.exists()) setStatus(statSnap.val());
            });

            const logsRef = ref(db, 'lecture_logs');
            onValue(logsRef, (logsSnap) => {
              if (logsSnap.exists()) {
                const allLogs = logsSnap.val();
                const myPastLogs = Object.values(allLogs).filter(log => log.teacherId === profile.initials);
                setMyLogs(myPastLogs.reverse());
              }
            });

            fetchMyClasses(profile.initials, profile);
          } else {
            setIsApproved(false);
            setLoading(false);
          }
        });
      } else {
        navigate('/');
      }
    });
    const alertRef = ref(db, 'system_alerts/latest');
    const unsubAlerts = onValue(alertRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        const alertDate = data.timestamp.split('T')[0];
        const todayDate = new Date().toISOString().split('T')[0];
        
        if (alertDate === todayDate) {
          setSystemAlert(data.message);
        }
      }
    });
    return () => {
      unsubscribe();
      if (unsubscribeProfile) unsubscribeProfile();
    };
  }, [navigate]);

  useEffect(() => {
    const assignmentsRef = ref(db, 'subject_assignments');
    const unsubAssignments = onValue(assignmentsRef, (snapshot) => {
      if (snapshot.exists()) {
        setSubjectAssignments(snapshot.val());
      } else {
        setSubjectAssignments({});
      }
    });

    return () => unsubAssignments();
  }, []);

  const requestNotificationPermission = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const result = await Notification.requestPermission();
      setNotificationPermission(result);
    } catch (error) {
      console.error('Notification permission error:', error);
      setNotificationPermission(Notification.permission);
    }
  };

  const playReminderSound = () => {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const audioContext = new AudioContextClass();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.value = 880;
      gain.gain.value = 0.12;

      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + 0.3);

      oscillator.onended = () => {
        audioContext.close();
      };
    } catch (error) {
      console.error('Sound playback error:', error);
    }
  };

  useEffect(() => {
    const checkReminders = () => {
      const todaysSchedule = mySchedule?.[actualToday] || [];
      if (!todaysSchedule.length) return;

      const now = new Date();
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const thresholds = [15, 10, 5];

      todaysSchedule.forEach((cls) => {
        if (!cls?.time) return;
        const startTimePart = cls.time.split(' to ')[0];
        const startMinutes = parseTimeToMinutes(startTimePart);
        const minutesUntil = startMinutes - nowMinutes;

        thresholds.forEach((threshold) => {
          if (minutesUntil === threshold) {
            const reminderKey = `${getTodayStr()}-${cls.slotId}-${threshold}`;
            if (!reminderLogRef.current.has(reminderKey)) {
              reminderLogRef.current.add(reminderKey);
              const sectionInfo = cls.section ? ` (Section ${cls.section})` : '';
              const reminderText = `Next class in ${threshold} min: ${cls.subject}${sectionInfo}`;
              setReminderMessage(reminderText);
              playReminderSound();
              if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                try {
                  new Notification(`Next class in ${threshold} min`, {
                    body: `${cls.subject}${sectionInfo} at ${startTimePart}`,
                  });
                } catch (error) {
                  console.error('Notification error:', error);
                }
              }
              if (reminderTimerRef.current) clearTimeout(reminderTimerRef.current);
              reminderTimerRef.current = setTimeout(() => setReminderMessage(null), 20000);
            }
          }
        });
      });
    };

    checkReminders();
    const intervalId = setInterval(checkReminders, 60000);
    return () => clearInterval(intervalId);
  }, [mySchedule, actualToday]);

  useEffect(() => {
    if (teacherData) {
      setProfileForm({
        name: teacherData.name || '',
        email: teacherData.email || auth.currentUser?.email || '',
        initials: teacherData.initials || '',
        teachingSemester: teacherData.teachingSemester || 'sem2',
        subjects: Array.isArray(teacherData.subjects) ? teacherData.subjects.join(', ') : (teacherData.subjects || ''),
        password: '',
      });
    }
  }, [teacherData]);

  
              
 const fetchMyClasses = async (myInitials, preferences = {}) => {
    const timeTableRef = ref(db, 'timetable');
    const snapshot = await get(timeTableRef);
    if (snapshot.exists()) {
      const allData = snapshot.val();
      const extractedClasses = { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [], saturday: [] };
      const semesterFilter = preferences?.teachingSemester || '';
      const subjectsFilter = Array.isArray(preferences?.subjects) ? preferences.subjects : [];
      const normalizedSubjects = new Set(
        subjectsFilter
          .map((subject) => String(subject).trim().toLowerCase())
          .filter(Boolean)
      );

      const assignmentsData = subjectAssignments || {};
      const teacherUid = auth.currentUser?.uid;
      const assignmentTargets = [];

      Object.keys(assignmentsData).forEach((semKey) => {
        const sections = assignmentsData[semKey] || {};
        Object.keys(sections).forEach((sectionName) => {
          const subjectMap = sections[sectionName] || {};
          Object.keys(subjectMap).forEach((subject) => {
            const entry = subjectMap[subject] || {};
            if (entry.teacherUid === teacherUid || (entry.teacherInitials && entry.teacherInitials === myInitials)) {
              assignmentTargets.push({
                semester: semKey,
                section: sectionName,
                subject: subject,
              });
            }
          });
        });
      });

      const assignmentMap = new Map();
      assignmentTargets.forEach((target) => {
        const key = `${target.semester}::${target.section}`;
        if (!assignmentMap.has(key)) assignmentMap.set(key, new Set());
        assignmentMap.get(key).add(String(target.subject).trim().toLowerCase());
      });
      const hasAssignments = assignmentTargets.length > 0;

      Object.keys(allData).forEach(semKey => {
        if (hasAssignments) {
          const hasSemesterAssignment = Array.from(assignmentMap.keys()).some((key) => key.startsWith(`${semKey}::`));
          if (!hasSemesterAssignment) return;
        } else if (semesterFilter && semKey !== semesterFilter) {
          return;
        }
        const sem = allData[semKey];
        Object.keys(sem.days).forEach(dayKey => {
          const day = sem.days[dayKey];
          day.sections.forEach(section => {
            const assignmentKey = `${semKey}::${section.name}`;
            const assignedSubjects = assignmentMap.get(assignmentKey);
            if (hasAssignments && !assignedSubjects) return;
            section.periods.forEach((period, pIndex) => {
              const normalizedSubject = String(period.subject || '').trim().toLowerCase();
              if (!normalizedSubject || normalizedSubject === 'tba' || normalizedSubject === 'break') return;

              if (hasAssignments) {
                if (!assignedSubjects?.has(normalizedSubject)) return;
              } else {
                if (period.teacher !== myInitials) return;
                if (normalizedSubjects.size && !normalizedSubjects.has(normalizedSubject)) return;
              }

              extractedClasses[dayKey].push({
                // Generate a unique ID for this specific timetable slot
                slotId: `${semKey}-${dayKey}-${section.name}-${pIndex}`,
                time: sem.time_slots[pIndex] || "Time Varies",
                section: section.name,
                room: section.room,
                subject: period.subject,
                semester: sem.name,
                completed: false
              });
            });
          });
        });
      });
      setMySchedule(extractedClasses);
      setViewClasses(extractedClasses[selectedDay] || []);
      calculateNextClass(extractedClasses[actualToday] || []);
    }
    setLoading(false);
  };
  const calculateNextClass = (classes) => {
    if (!classes || classes.length === 0) return;
    const now = new Date();
    const currentTime = now.getHours() * 60 + now.getMinutes();
    let found = false;

    classes.forEach(cls => {
      const startTimePart = cls.time.split(' to ')[0];
      let [time, modifier] = startTimePart.split(' ');
      let [hours, minutes] = time.split(':');
      if (hours === '12') hours = '0';
      if (modifier.toLowerCase() === 'pm') hours = parseInt(hours, 10) + 12;
      const classStartTime = parseInt(hours, 10) * 60 + parseInt(minutes, 10);

      if (!found && classStartTime > currentTime - 60) {
        setNextClassAlert(cls);
        found = true;
      }
    });
  };

  useEffect(() => {
    setViewClasses(mySchedule[selectedDay] || []);
  }, [selectedDay, mySchedule]);

  useEffect(() => {
    if (teacherData?.initials) {
      fetchMyClasses(teacherData.initials, teacherData);
    }
  }, [subjectAssignments]);

  const handleStatusChange = async (newStatus) => {
    setStatus(newStatus); 
    if (teacherData && teacherData.initials) {
      await set(ref(db, `faculty_status/${teacherData.initials}`), newStatus);
    }
  };

  const handleMarkCompleted = async (cls) => {
    // 1. Security Check
    if (selectedDay !== actualToday) {
      alert("You can only log classes for the current day.");
      return;
    }

    // 2. Prepare Database References
    const logRef = ref(db, 'lecture_logs');
    const newLog = {
      slotId: cls.slotId,
      teacherId: teacherData.initials,
      teacherName: teacherData.name,
      subject: cls.subject,
      section: cls.section,
      semester: cls.semester,
      room: cls.room,
      date: getTodayStr(),
      timestamp: new Date().getTime()
    };

    // 3. Push to Firebase
    try { 
      await push(logRef, newLog); 
      // Note: We don't need setViewClasses manually here 
      // because the onValue listener at the top handles the UI update!
    } catch (error) { 
      console.error("Failed to log lecture:", error); 
      alert("Error saving to database.");
    }
  }; // <--- Only close the function once, at the very end!
  const handleLogout = () => signOut(auth).then(() => navigate('/'));

  const handleProfileChange = (e) => {
    const { name, value } = e.target;
    setProfileForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileError('');
    setProfileSuccess('');
    setProfileSaving(true);

    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Not authenticated.');

      if (profileForm.email && profileForm.email !== user.email) {
        await updateEmail(user, profileForm.email);
      }
      if (profileForm.password) {
        await updatePassword(user, profileForm.password);
      }

      const subjectsList = profileForm.subjects
        .split(',')
        .map((subject) => subject.trim())
        .filter(Boolean);

      await update(ref(db, `users/${user.uid}`), {
        name: profileForm.name,
        email: profileForm.email,
        initials: profileForm.initials,
        teachingSemester: profileForm.teachingSemester,
        subjects: subjectsList,
      });

      setTeacherData((prev) => ({
        ...prev,
        name: profileForm.name,
        email: profileForm.email,
        initials: profileForm.initials,
        teachingSemester: profileForm.teachingSemester,
        subjects: subjectsList,
      }));
      fetchMyClasses(profileForm.initials, { teachingSemester: profileForm.teachingSemester, subjects: subjectsList });
      setProfileForm((prev) => ({ ...prev, password: '' }));
      setProfileSuccess('Profile updated successfully.');
    } catch (err) {
      setProfileError(err?.message || 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  if (loading) return <div className="min-h-screen bg-slate-50 flex items-center justify-center font-bold text-slate-500 text-xl animate-pulse">Loading Portal...</div>;

  if (isApproved === false) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center font-sans p-6">
        <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-200 text-center max-w-md">
          <div className="text-3xl mb-3">⏳</div>
          <h2 className="text-2xl font-extrabold text-slate-800 mb-2">Approval Pending</h2>
          <p className="text-slate-600 mb-6">Your account is awaiting admin approval. You will get access once approved.</p>
          <button
            onClick={handleLogout}
            className="bg-teal-700 hover:bg-teal-800 text-white px-5 py-2 rounded-xl font-bold"
          >
            Logout
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row font-sans">
      
      {/* SIDEBAR */}
      <aside className="w-full md:w-64 bg-teal-900 text-white flex flex-col shadow-xl z-10">
        <div className="p-6 border-b border-teal-800">
          <h1 className="text-2xl font-extrabold tracking-widest text-teal-300">V.V.F.G.C</h1>
          <p className="text-teal-400 text-xs mt-1 uppercase tracking-wider">Faculty Portal</p>
        </div>
        <div className="p-6 relative text-center md:text-left">
          <button onClick={handleLogout} className="absolute top-4 right-4 text-[10px] bg-teal-800 hover:bg-teal-700 px-2 py-1 rounded font-bold transition-colors">Logout</button>
          <div className="w-16 h-16 bg-teal-700 rounded-full flex items-center justify-center text-2xl font-bold mb-3 shadow-inner mx-auto md:mx-0">
            {teacherData?.initials}
          </div>
          <h2 className="text-xl font-bold">{teacherData?.name}</h2>
          <p className="text-teal-300 text-sm">Dept of Computer Apps</p>
        </div>
        <nav className="flex-1 px-4 space-y-2 mt-2">
          <button onClick={() => setActiveTab('schedule')} className={`w-full text-left px-4 py-3 rounded-xl font-bold shadow-lg flex items-center gap-3 transition-all ${activeTab === 'schedule' ? 'bg-teal-700 text-white' : 'text-teal-200 hover:bg-teal-800'}`}>📋 My Schedule</button>
          <button onClick={() => setActiveTab('logs')} className={`w-full text-left px-4 py-3 rounded-xl font-bold shadow-lg flex items-center gap-3 transition-all ${activeTab === 'logs' ? 'bg-teal-700 text-white' : 'text-teal-200 hover:bg-teal-800'}`}>📝 Lecture Logs</button>
          <button onClick={() => setActiveTab('profile')} className={`w-full text-left px-4 py-3 rounded-xl font-bold shadow-lg flex items-center gap-3 transition-all ${activeTab === 'profile' ? 'bg-teal-700 text-white' : 'text-teal-200 hover:bg-teal-800'}`}>⚙️ Edit Profile</button>
        </nav>
      </aside>

      {/* MAIN CONTENT */}
      <main className="flex-1 p-4 md:p-8 overflow-auto">

        {systemAlert && (
          <div className="bg-blue-600 text-white p-4 mb-6 rounded-2xl shadow-lg flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="text-2xl">🔔</div>
              <div>
                <h4 className="font-black text-xs text-blue-200 uppercase tracking-widest">Live Update</h4>
                <p className="font-bold text-sm">{systemAlert}</p>
              </div>
            </div>
            <button onClick={() => setSystemAlert(null)} className="bg-white/20 hover:bg-white/30 px-3 py-1 rounded-lg text-xs font-bold transition-all">
              Dismiss
            </button>
          </div>
        )}

        {notificationPermission !== 'unsupported' && notificationPermission !== 'granted' && (
          <div className="bg-slate-50 border border-slate-200 text-slate-700 p-4 mb-6 rounded-2xl shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="text-xl">🔔</div>
              <div>
                <p className="font-bold text-sm">Enable browser notifications for class reminders.</p>
                <p className="text-xs text-slate-500">You may need to allow notifications in your browser settings.</p>
              </div>
            </div>
            <button
              onClick={requestNotificationPermission}
              className="bg-slate-900 hover:bg-slate-800 text-white px-3 py-2 rounded-lg text-xs font-bold transition-all"
            >
              Enable
            </button>
          </div>
        )}

        {reminderMessage && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 p-4 mb-6 rounded-2xl shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="text-xl">⏰</div>
              <p className="font-bold text-sm">{reminderMessage}</p>
            </div>
            <button
              onClick={() => setReminderMessage(null)}
              className="bg-amber-100 hover:bg-amber-200 px-3 py-1 rounded-lg text-xs font-bold transition-all"
            >
              Dismiss
            </button>
          </div>
        )}
        
        {activeTab === 'schedule' && nextClassAlert && (
          <div className="bg-gradient-to-r from-teal-600 to-blue-600 p-1 rounded-2xl mb-8 shadow-lg">
            <div className="bg-white p-4 rounded-xl flex items-center justify-between">
               <div className="flex items-center gap-4">
                  <div className="w-12 h-12 bg-teal-100 rounded-full flex items-center justify-center text-2xl animate-bounce">🔔</div>
                  <div>
                    <h4 className="text-slate-500 text-[10px] font-bold uppercase tracking-widest">Next Class Reminder</h4>
                    <p className="text-slate-800 font-extrabold text-base">{nextClassAlert.subject} at {nextClassAlert.time.split(' to ')[0]}</p>
                  </div>
               </div>
               <div className="hidden md:block">
                  <span className="bg-teal-600 text-white px-4 py-2 rounded-lg font-bold text-xs">Room {nextClassAlert.room}</span>
               </div>
            </div>
          </div>
        )}

        {activeTab === 'schedule' && (
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 mb-8 flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
            <div>
              <h2 className="text-2xl font-extrabold text-slate-800">Welcome back, {teacherData?.name?.split(' ')[0]}</h2>
              <p className="text-slate-500 mt-1 font-medium italic">Today is {new Date().toLocaleDateString('en-GB', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-200 w-full md:w-auto">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 text-center md:text-left px-2">Set Live Status</p>
              <div className="flex gap-2">
                <button onClick={() => handleStatusChange('green')} className={`flex-1 md:flex-none px-4 py-2 rounded-lg font-bold text-sm transition-all ${status === 'green' ? 'bg-green-500 text-white shadow-lg' : 'bg-white border border-slate-200'}`}>Available</button>
                <button onClick={() => handleStatusChange('yellow')} className={`flex-1 md:flex-none px-4 py-2 rounded-lg font-bold text-sm transition-all ${status === 'yellow' ? 'bg-yellow-400 text-slate-900 shadow-lg' : 'bg-white border border-slate-200'}`}>Busy</button>
                <button onClick={() => handleStatusChange('red')} className={`flex-1 md:flex-none px-4 py-2 rounded-lg font-bold text-sm transition-all ${status === 'red' ? 'bg-red-500 text-white shadow-lg' : 'bg-white border border-slate-200'}`}>Absent</button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'schedule' && (
          <>
            <div className="flex gap-2 overflow-x-auto pb-4 mb-2">
                {['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map(day => (
                  <button key={day} onClick={() => setSelectedDay(day)} className={`px-5 py-2 rounded-xl font-bold uppercase tracking-wider text-xs whitespace-nowrap transition-all ${selectedDay === day ? 'bg-teal-800 text-white shadow-md' : 'bg-white text-slate-500 hover:bg-slate-100 border border-slate-200'}`}>{day}</button>
                ))}
            </div>
            <h3 className="text-xl font-bold text-slate-800 mb-4 flex items-center gap-2 mt-4 uppercase">📅 {selectedDay}'s Classes</h3>
            <div className="grid gap-4">
              {viewClasses.length > 0 ? (
                viewClasses.map((cls) => {
                  // --- THE NEW LOGIC CHECKS ---
                  const classStartTime = parseTimeToMinutes(cls.time.split(' to ')[0]);
                  const nowMinutes = (new Date().getHours() * 60) + new Date().getMinutes();
                  
                  // Check 1: Is this class in the future? (Lock it)
                  const isFuture = (selectedDay === actualToday) && (nowMinutes < classStartTime);
                  
                  // Check 2: Has this class already been logged in the DB for today?
                  const isAlreadyLogged = myLogs.some(log => log.slotId === cls.slotId && log.date === getTodayStr());

                  return (
                    <div key={cls.slotId} className={`bg-white rounded-xl shadow-sm border p-5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 transition-all ${isAlreadyLogged ? 'border-green-200 bg-green-50/30' : 'border-slate-200'}`}>
                      
                      <div className="flex gap-4 items-center">
                        <div className={`w-16 h-16 rounded-xl flex flex-col items-center justify-center font-bold ${isAlreadyLogged ? 'bg-green-100 text-green-700' : 'bg-teal-50 text-teal-700'}`}>
                          <span className="text-xs uppercase">Room</span>
                          <span className="text-xl">{cls.room}</span>
                        </div>
                        <div>
                          <h4 className="text-lg font-bold text-slate-800">{cls.subject} <span className="text-slate-400 font-medium text-sm">| Section {cls.section}</span></h4>
                          <p className="text-slate-500 font-medium">{cls.time}</p>
                        </div>
                      </div>

                      {/* --- THE DYNAMIC BUTTON LOGIC --- */}
                      <div className="w-full md:w-auto text-center">
                        {isAlreadyLogged ? (
                          <div className="px-4 py-2 bg-green-100 text-green-700 font-bold rounded-lg text-sm flex items-center gap-2 justify-center">
                            ✓ Already Logged
                          </div>
                        ) : selectedDay !== actualToday ? (
                          <div className="px-4 py-2 bg-slate-100 text-slate-400 font-bold rounded-lg text-xs uppercase tracking-widest border border-slate-200">
                            View Only
                          </div>
                        ) : isFuture ? (
                          <div className="px-4 py-2 bg-blue-50 text-blue-500 font-bold rounded-lg text-xs uppercase border border-blue-100 italic">
                            Starts at {cls.time.split(' to ')[0]}
                          </div>
                        ) : (
                          <button 
                            onClick={() => handleMarkCompleted(cls)} 
                            className="px-6 py-2.5 bg-slate-900 text-white font-bold rounded-lg hover:bg-teal-700 transition-all w-full md:w-auto shadow-md"
                          >
                            Mark Completed
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="p-10 text-center bg-white rounded-2xl border-2 border-dashed border-slate-200">
                  <p className="text-slate-400 font-bold">No classes scheduled for {selectedDay}.</p>
                </div>
              )}
            </div>
          </>
        )}

        {activeTab === 'logs' && (
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
            <h2 className="text-2xl font-extrabold text-slate-800 mb-6 flex items-center gap-2">📝 Your Lecture Logs</h2>
            {myLogs.length > 0 ? (
              <div className="space-y-3">
                {myLogs.map((log, index) => (
                  <div key={index} className="p-4 border-l-4 border-teal-500 bg-slate-50 rounded-r-xl flex justify-between items-center">
                    <div><h4 className="font-bold text-slate-800">{log.subject} <span className="text-slate-500 text-sm">({log.section})</span></h4><p className="text-xs text-slate-500 font-medium">{log.semester} • Room {log.room}</p></div>
                    <div className="text-right"><span className="block text-sm font-bold text-teal-700">{log.date}</span><span className="text-xs text-slate-400 font-medium uppercase text-center">Receipt Saved</span></div>
                  </div>
                ))}
              </div>
            ) : <p className="text-slate-500">No logs found.</p>}
          </div>
        )}

        {activeTab === 'profile' && (
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 max-w-2xl">
            <h2 className="text-2xl font-extrabold text-slate-800 mb-2">Edit Profile</h2>
            <p className="text-slate-500 mb-6">Update your account details. Password change is optional.</p>

            {profileError && (
              <div className="bg-red-50 text-red-600 p-3 rounded-lg text-center font-bold mb-6 border border-red-100">
                {profileError}
              </div>
            )}

            {profileSuccess && (
              <div className="bg-green-50 text-green-700 p-3 rounded-lg text-center font-bold mb-6 border border-green-100">
                {profileSuccess}
              </div>
            )}

            <form onSubmit={handleProfileSave} className="space-y-5">
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Full Name</label>
                <input
                  type="text"
                  name="name"
                  value={profileForm.name}
                  onChange={handleProfileChange}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none transition-all font-medium"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Email Address</label>
                <input
                  type="email"
                  name="email"
                  value={profileForm.email}
                  onChange={handleProfileChange}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none transition-all font-medium"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Timetable Initials</label>
                <input
                  type="text"
                  name="initials"
                  value={profileForm.initials}
                  onChange={handleProfileChange}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none transition-all font-medium"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Teaching Semester</label>
                <select
                  name="teachingSemester"
                  value={profileForm.teachingSemester}
                  onChange={handleProfileChange}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none transition-all font-medium"
                  required
                >
                  <option value="sem2">1st Year (2nd Sem)</option>
                  <option value="sem4">2nd Year (4th Sem)</option>
                  <option value="sem6">3rd Year (6th Sem)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Subjects (comma separated)</label>
                <input
                  type="text"
                  name="subjects"
                  value={profileForm.subjects}
                  onChange={handleProfileChange}
                  placeholder="e.g. DBMS, OOP, Python"
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none transition-all font-medium"
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">New Password (optional)</label>
                <input
                  type="password"
                  name="password"
                  value={profileForm.password}
                  onChange={handleProfileChange}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-teal-500 focus:outline-none transition-all font-medium"
                />
              </div>
              <button
                type="submit"
                disabled={profileSaving}
                className="w-full bg-teal-700 hover:bg-teal-800 text-white font-bold py-3.5 rounded-xl shadow-lg transition-all active:scale-95 disabled:opacity-70"
              >
                {profileSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
};

export default TeacherDash;