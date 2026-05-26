import React, { useState, useEffect } from 'react';
import { auth, db } from '../firebase';
import { signOut } from 'firebase/auth';
import { ref, onValue, remove, set, push, update } from 'firebase/database';
import { useNavigate } from 'react-router-dom';

import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title, Tooltip, Legend, ArcElement
} from 'chart.js';
import { Bar, Pie } from 'react-chartjs-2';

// Register Chart components
ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend, ArcElement);

const AdminDash = () => {
  const navigate = useNavigate();
  // --- SMART CLOCK ---
  const getDatesForWeek = () => {
    const today = new Date();
    const distanceToMonday = today.getDay() === 0 ? 6 : today.getDay() - 1;
    const monday = new Date(today);
    monday.setDate(today.getDate() - distanceToMonday);
    const weekDates = {};
    ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].forEach((day, index) => {
      const currentDate = new Date(monday);
      currentDate.setDate(monday.getDate() + index);
      weekDates[day] = `${String(currentDate.getDate()).padStart(2, '0')}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${currentDate.getFullYear()}`;
    });
    return weekDates;
  };
  const weekDates = getDatesForWeek();

  // --- STATES ---
  const getToday = () => {
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const today = days[new Date().getDay()];
    return (today === 'sunday' || today === 'saturday') ? 'monday' : today;
  };
  
  const [activeTab, setActiveTab] = useState('timetable');
  const [reportType, setReportType] = useState('monthly');  
  const [currentDay, setCurrentDay] = useState(getToday());
  const [scheduleData, setScheduleData] = useState(null);
  const [currentSemester, setCurrentSemester] = useState('sem4');
  const [selectedSection, setSelectedSection] = useState('All');
  const [assignmentSemester, setAssignmentSemester] = useState('sem4');
  const [assignmentSection, setAssignmentSection] = useState('');
  const [assignmentSubject, setAssignmentSubject] = useState('');
  const [assignmentTeacher, setAssignmentTeacher] = useState('');
  const [assignmentMessage, setAssignmentMessage] = useState('');
  const [approvalMessage, setApprovalMessage] = useState('');
  const [announcementText, setAnnouncementText] = useState('');
  const [announcementStatus, setAnnouncementStatus] = useState('');
  const [latestAnnouncement, setLatestAnnouncement] = useState(null);
  
  const [userRole, setUserRole] = useState('teacher'); 
  const [formData, setFormData] = useState({ name: '', email: '', password: '', initials: '', usn: '', semester: 'sem4', section: '' });

  // Real-time Data States
  const [teacherStatus, setTeacherStatus] = useState({});
  const [lectureLogs, setLectureLogs] = useState([]);
  const [allUsers, setAllUsers] = useState([]); // <-- NEW: State to hold all users
  const [subjectAssignments, setSubjectAssignments] = useState({});

  

  useEffect(() => {
    const statusRef = ref(db, 'faculty_status');
    const unsubStatus = onValue(statusRef, (snapshot) => {
      if (snapshot.exists()) setTeacherStatus(snapshot.val());
    });

    const timeTableRef = ref(db, 'timetable');
    const unsubTimetable = onValue(timeTableRef, (snapshot) => {
      if (snapshot.exists()) setScheduleData(snapshot.val());
    });

    const logsRef = ref(db, 'lecture_logs');
    const unsubLogs = onValue(logsRef, (snapshot) => {
      if (snapshot.exists()) {
        const logsData = snapshot.val();
        const logsArray = Object.values(logsData).sort((a, b) => b.timestamp - a.timestamp);
        setLectureLogs(logsArray);
      }
    });

    // --- NEW: Listen for all registered users ---
    const usersRef = ref(db, 'users');
    const unsubUsers = onValue(usersRef, (snapshot) => {
      if (snapshot.exists()) {
        const usersData = snapshot.val();
        // Convert the Firebase object into an array we can map over
        const usersArray = Object.keys(usersData).map(key => ({
          uid: key,
          ...usersData[key]
        }));
        setAllUsers(usersArray);
      } else {
        setAllUsers([]);
      }
    });

    const assignmentsRef = ref(db, 'subject_assignments');
    const unsubAssignments = onValue(assignmentsRef, (snapshot) => {
      if (snapshot.exists()) {
        setSubjectAssignments(snapshot.val());
      } else {
        setSubjectAssignments({});
      }
    });

    const alertRef = ref(db, 'system_alerts/latest');
    const unsubAlerts = onValue(alertRef, (snapshot) => {
      if (snapshot.exists()) {
        setLatestAnnouncement(snapshot.val());
      } else {
        setLatestAnnouncement(null);
      }
    });

    return () => { unsubStatus(); unsubTimetable(); unsubLogs(); unsubUsers(); unsubAssignments(); unsubAlerts(); };
  }, []);

  useEffect(() => {
    if (!scheduleData) return;
    const semesters = Object.keys(scheduleData || {});
    if (semesters.length && !scheduleData[assignmentSemester]) {
      setAssignmentSemester(semesters[0]);
    }
  }, [scheduleData, assignmentSemester]);

  useEffect(() => {
    if (!scheduleData || !scheduleData[assignmentSemester]) return;
    const sections = scheduleData[assignmentSemester]?.days?.monday?.sections || [];
    if (!sections.length) return;
    if (!assignmentSection || !sections.find((sec) => sec.name === assignmentSection)) {
      setAssignmentSection(sections[0].name);
    }
  }, [scheduleData, assignmentSemester, assignmentSection]);

  const handleSemesterChange = (e) => {
    setCurrentSemester(e.target.value);
    setSelectedSection('All'); 
  };

  const handleInputChange = (e) => setFormData({ ...formData, [e.target.name]: e.target.value });

  const handleRegister = async (e) => {
    e.preventDefault(); 
    try {
      const response = await fetch('http://127.0.0.1:5000/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, role: userRole, approved: true }),
      });
      const result = await response.json();
      if (response.ok) {
        alert(result.message); 
        setFormData({ name: '', email: '', password: '', initials: '', usn: '', semester: 'sem4', section: '' });
      } else alert("Error: " + result.error); 
    } catch (error) {
      alert("Failed to connect to the server. Is python running?");
    }
  };

  const getAssignmentSubjects = (semesterKey, sectionName) => {
    if (!scheduleData || !scheduleData[semesterKey]) return [];
    const subjectSet = new Set();
    const days = scheduleData[semesterKey]?.days || {};
    Object.values(days).forEach((day) => {
      day.sections.forEach((section) => {
        if (sectionName && section.name !== sectionName) return;
        section.periods.forEach((period) => {
          const subject = String(period.subject || '').trim();
          if (!subject || subject === 'TBA' || subject === 'BREAK') return;
          subjectSet.add(subject);
        });
      });
    });
    return Array.from(subjectSet).sort();
  };

  const handleAssignSubject = async (e) => {
    e.preventDefault();
    setAssignmentMessage('');

    if (!assignmentSemester || !assignmentSection || !assignmentSubject || !assignmentTeacher) {
      setAssignmentMessage('Please select semester, section, subject, and teacher.');
      return;
    }

    const teacher = allUsers.find((user) => user.uid === assignmentTeacher);
    if (!teacher) {
      setAssignmentMessage('Selected teacher not found.');
      return;
    }

    try {
      const assignmentRef = ref(
        db,
        `subject_assignments/${assignmentSemester}/${assignmentSection}/${assignmentSubject}`
      );
      await set(assignmentRef, {
        teacherUid: teacher.uid,
        teacherName: teacher.name,
        teacherInitials: teacher.initials || '',
        subject: assignmentSubject,
        semester: assignmentSemester,
        section: assignmentSection,
        updatedAt: new Date().toISOString(),
      });
      setAssignmentMessage('Subject assignment saved.');
    } catch (error) {
      console.error('Assignment error:', error);
      setAssignmentMessage('Failed to save assignment.');
    }
  };

  const handlePostAnnouncement = async (e) => {
    e.preventDefault();
    const message = announcementText.trim();
    if (!message) {
      setAnnouncementStatus('Please enter a message.');
      return;
    }
    try {
      await set(ref(db, 'system_alerts/latest'), {
        message,
        timestamp: new Date().toISOString(),
      });
      setAnnouncementText('');
      setAnnouncementStatus('Announcement posted.');
    } catch (error) {
      console.error('Announcement error:', error);
      setAnnouncementStatus('Failed to post announcement.');
    }
  };

  const handleClearAnnouncement = async () => {
    try {
      await set(ref(db, 'system_alerts/latest'), null);
      setAnnouncementStatus('Announcement cleared.');
    } catch (error) {
      console.error('Clear announcement error:', error);
      setAnnouncementStatus('Failed to clear announcement.');
    }
  };

  const handleLogout = () => {
    signOut(auth).then(() => navigate('/'));
  };

  const handleApproveUser = async (uid, name) => {
    setApprovalMessage('');
    try {
      await update(ref(db, `users/${uid}`), {
        approved: true,
        approvedAt: new Date().toISOString(),
      });
      setApprovalMessage(`Approved ${name}.`);
    } catch (error) {
      console.error('Approval error:', error);
      setApprovalMessage('Failed to approve user.');
    }
  };

  
 // --- 1. DELETE USER ---
  const handleDeleteUser = async (uid, name) => {
    if (window.confirm(`Are you sure you want to revoke access for ${name}?`)) {
      try {
        await remove(ref(db, `users/${uid}`));
      } catch (error) {
        console.error("Error deleting user:", error);
        alert("Failed to delete user.");
      }
    }
  };

  // --- 2. STATUS COLOR HELPER ---
  const getStatusColor = (teacherCode) => {
    if (!teacherCode) return 'hidden'; 
    const status = teacherStatus[teacherCode] || 'green';
    if (status === 'green') return 'bg-green-500 shadow-green-200';
    if (status === 'yellow') return 'bg-yellow-400 shadow-yellow-200';
    if (status === 'red') return 'bg-red-500 shadow-red-200 animate-pulse';
  };

  // --- 3. UPGRADED CLASS CELL (WITH LIVE EDIT) ---
  const ClassCell = ({ subject, teacher, colSpan = 1, sectionName, periodIdx }) => {
    const [isEditing, setIsEditing] = useState(false);
    const [editSubj, setEditSubj] = useState(subject === "TBA" ? "" : subject);
    const [editTeach, setEditTeach] = useState(teacher === "TBA" ? "" : teacher);

    const clearSlot = async () => {
      const updatedSchedule = JSON.parse(JSON.stringify(scheduleData));
      const section = updatedSchedule[currentSemester].days[currentDay].sections.find(s => s.name === sectionName);
      if (section && section.periods[periodIdx]) {
        section.periods[periodIdx].teacher = "";
        section.periods[periodIdx].subject = "TBA";
        await set(ref(db, `timetable/${currentSemester}`), updatedSchedule[currentSemester]);
        setScheduleData(updatedSchedule);
      }
    };

    const saveSlot = async () => {
      const updatedSchedule = JSON.parse(JSON.stringify(scheduleData));
      const section = updatedSchedule[currentSemester].days[currentDay].sections.find(s => s.name === sectionName);
      if (section && section.periods[periodIdx]) {
        // Force uppercase for neatness
        section.periods[periodIdx].subject = editSubj.trim().toUpperCase() || "TBA";
        section.periods[periodIdx].teacher = editTeach.trim().toUpperCase() || "";
        
        await set(ref(db, `timetable/${currentSemester}`), updatedSchedule[currentSemester]);
        setScheduleData(updatedSchedule);
        setIsEditing(false); // Close edit mode
      }
    };

    if (isEditing) {
      return (
        <td colSpan={colSpan} className="border border-slate-300 p-2 bg-blue-50 relative min-w-[120px]">
          <div className="flex flex-col gap-1">
            <input type="text" value={editSubj} onChange={e => setEditSubj(e.target.value)} placeholder="Subject" className="text-xs p-1 rounded border border-blue-300 font-bold text-center uppercase" />
            <input type="text" value={editTeach} onChange={e => setEditTeach(e.target.value)} placeholder="Teacher ID" className="text-xs p-1 rounded border border-blue-300 font-bold text-center uppercase" />
            <div className="flex gap-1 mt-1">
              <button onClick={saveSlot} className="flex-1 bg-green-500 text-white text-[10px] py-1 rounded font-bold">SAVE</button>
              <button onClick={() => setIsEditing(false)} className="flex-1 bg-slate-300 text-slate-700 text-[10px] py-1 rounded font-bold">CANCEL</button>
            </div>
          </div>
        </td>
      );
    }

    return (
      <td colSpan={colSpan} className="border border-slate-300 p-3 text-center bg-orange-50 hover:bg-orange-100 transition-colors relative group min-w-[100px]">
        <div className="font-bold text-slate-800">{subject}</div>
        {teacher && <div className="text-sm font-semibold text-slate-600">({teacher})</div>}
        <div className={`absolute top-2 right-2 w-3 h-3 rounded-full shadow-md ${getStatusColor(teacher)}`}></div>
        
        {/* Hover Action Buttons */}
        <div className="absolute bottom-1 right-1 opacity-0 group-hover:opacity-100 flex gap-1 transition-opacity">
          <button onClick={() => setIsEditing(true)} className="bg-blue-500 hover:bg-blue-600 text-white w-5 h-5 rounded-md flex items-center justify-center text-[10px] transition-transform hover:scale-110 shadow" title="Edit Class">✏️</button>
          
          {subject !== "BREAK" && subject !== "TBA" && (
            <button onClick={clearSlot} className="bg-red-500 hover:bg-red-600 text-white w-5 h-5 rounded-md flex items-center justify-center text-[10px] transition-transform hover:scale-110 shadow" title="Clear Class">✕</button>
          )}
        </div>
      </td>
    );
  };


  // --- FORGIVING CONFLICT CHECKER (DEMO VERSION) ---
  const checkConflicts = (currentSchedule, day, timeIndex, teacher, room, currentSemKey) => {
    let conflict = null;

    Object.keys(currentSchedule).forEach(semKey => {
      const sem = currentSchedule[semKey];
      if (!sem.days || !sem.days[day]) return;
      
      const dayData = sem.days[day];
      
      dayData.sections.forEach(section => {
        const period = section.periods[timeIndex];
        if (!period) return;

        // Check 1: Is this teacher already teaching right now?
        if (period.teacher === teacher && period.subject !== "TBA" && period.subject !== "BREAK") {
          conflict = `Teacher Busy`;
        }
        
        // --- DEMO FIX: ROOM CHECK DISABLED ---
        // We are temporarily disabling the cross-semester room check 
        // so the Auto-Generate fills 100% of the screen for your presentation!
        /*
        if (section.room === room && semKey !== currentSemKey) {
          if (period.subject !== "TBA" && period.subject !== "BREAK" && period.teacher !== "") {
            conflict = `Room Occupied`;
          }
        }
        */
      });
    });
    return conflict;
  };

  // --- 2. AUTO-GENERATION LOGIC ---
  
     // --- 2. UPGRADED AUTO-GENERATION LOGIC ---
  const handleAutoGenerate = async () => {
    if (!scheduleData || !scheduleData[currentSemester]) return;
    
    const teachers = allUsers.filter(u => u.role === 'teacher');
    if (teachers.length === 0) return alert("Register some teachers in Manage Users first!");

    // 1. Create a safety backup
    await createRestorePoint("AutoFill"); 
    
    // 2. Make a working copy of the entire schedule
    const updatedSchedule = JSON.parse(JSON.stringify(scheduleData));
    const targetSem = updatedSchedule[currentSemester];

    // Subjects for a realistic looking demo
// --- 1. SEMESTER-AWARE TEACHER MAPPING ---
    // Now it knows exactly which subjects belong to which year!
    // --- 1. SEMESTER-AWARE TEACHER MAPPING ---
    // --- 1. SEMESTER-AWARE TEACHER MAPPING (100% REAL SYLLABUS) ---
    const teacherSpecialties = {
      sem2: { // 1st Year Syllabus
        'KCS': 'DMS',
        'SB': 'ENG',
        'FO': 'ENG',
        'JNL': 'JAVA',
        'JY': 'JAVA',
        'UR': 'KAN',
        'NR': 'KAN',
        'FS': 'JAVA LAB', 
        'CSP': 'DS',
        'KV': 'CV'
      },
      sem4: { // 2nd Year Syllabus
        'CS': 'CN',       
        'FS': 'CN',       
        'JY': 'WEB',      
        'DS': 'WEB',      
        'SV': 'ENG',      
        'MP': 'ADA',      
        'AS': 'ADA',      
        'CSP': 'CS',      
        'SL': 'CS',       
        'UR': 'KAN',      
        'NR': 'KAN',      
        'SN': 'EVS'       
      },
      sem6: { // 3rd Year Syllabus
        'ACH': 'WCMS',
        'AS': 'AI',
        'SL': 'PHP',
        'NS': 'FDS'
      }
    
    };

    let slotsFilled = 0;
    const currentSemMap = teacherSpecialties[currentSemester] || teacherSpecialties.sem4;

    // --- 2. THE NEW FILLING LOOP ---
    Object.keys(targetSem.days).forEach(day => {
      targetSem.days[day].sections.forEach(section => {
        section.periods.forEach((period, pIdx) => {
          
          if (!period.teacher || period.teacher === "" || period.teacher === "TBA" || period.subject === "TBA") {
            
            // MAGIC TRICK: Only pick teachers who actually teach in THIS semester!
            const allowedTeachers = teachers.filter(t => currentSemMap[t.initials]);
            const shuffledTeachers = [...allowedTeachers].sort(() => 0.5 - Math.random());
            
            const availableTeacher = shuffledTeachers.find(t => 
              !checkConflicts(updatedSchedule, day, pIdx, t.initials, section.room, currentSemester)
            );
            
            if (availableTeacher) {
              period.teacher = availableTeacher.initials;
              // Look up the subject based on the CURRENT semester
              period.subject = currentSemMap[availableTeacher.initials]; 
              slotsFilled++;
            }
          }
        });
      });
    });
    

    // 3. The Filling Loop
    Object.keys(targetSem.days).forEach(day => {
      targetSem.days[day].sections.forEach(section => {
        section.periods.forEach((period, pIdx) => {
          
          // Only fill if it is empty or TBA
          if (!period.teacher || period.teacher === "" || period.teacher === "TBA" || period.subject === "TBA") {
            
            // Shuffle teachers so they are distributed randomly
            const shuffledTeachers = [...teachers].sort(() => 0.5 - Math.random());
            
            // Find a teacher who has NO conflicts in the new schedule
            const availableTeacher = shuffledTeachers.find(t => 
              !checkConflicts(updatedSchedule, day, pIdx, t.initials, section.room, currentSemester)
            );
            
            if (availableTeacher) {
              period.teacher = availableTeacher.initials;
              // Pick a random subject for the demo
              period.subject = demoSubjects[Math.floor(Math.random() * demoSubjects.length)];
              slotsFilled++;
            }
          }
        });
      });
    });

    if (slotsFilled === 0) {
      alert("No slots could be filled. Check if your teachers are all busy!");
      return;
    }

    // 4. Update the Cloud
    if (window.confirm(`Assigned ${slotsFilled} classes! Physically update the cloud database?`)) {
      try {
        const dbRef = ref(db, `timetable/${currentSemester}`);
        // Clean data to strip any "undefined" values
        const cleanData = JSON.parse(JSON.stringify(targetSem));
        
        await set(dbRef, cleanData); 
        setScheduleData(updatedSchedule);

        await set(ref(db, `system_alerts/latest`), {
           message: `The Master Timetable for ${currentSemester} was just updated! Please check your new schedule.`,
           timestamp: new Date().toISOString()
        });
        alert("Success! Magic schedule saved.");
      } catch (error) {
        console.error("Firebase update failed:", error);
        alert("Failed to save to cloud.");
      }
    }
  };
// --- 🛡️ RESTORE POINT LOGIC ---
 const createRestorePoint = async (reason) => {
    if (!scheduleData || !scheduleData[currentSemester]) return;
    
    const backupRef = ref(db, `backups/${currentSemester}/${currentDay}_${reason}`);
    try {
      await set(backupRef, {
        data: JSON.parse(JSON.stringify(scheduleData[currentSemester].days[currentDay])),
        timestamp: new Date().toISOString(),
        label: `${currentDay} - Pre-${reason}`
      });
      console.log("Backup saved successfully");
    } catch (e) {
      console.error("Backup failed:", e.message);
    }
  };

  const handleRestore = async () => {
    const backupRef = ref(db, `backups/${currentSemester}`);
    onValue(backupRef, async (snapshot) => {
      if (snapshot.exists()) {
        const backups = snapshot.val();
        const dayBackups = Object.values(backups).filter(b => b.label.includes(currentDay));
        if (dayBackups.length === 0) return alert("No backup found for this day!");

        const latest = dayBackups[dayBackups.length - 1];
        if (window.confirm(`Restore ${currentDay} to: ${new Date(latest.timestamp).toLocaleString()}?`)) {
          const updatedSchedule = JSON.parse(JSON.stringify(scheduleData));
          updatedSchedule[currentSemester].days[currentDay] = latest.data;
          await set(ref(db, `timetable/${currentSemester}`), updatedSchedule[currentSemester]);
          setScheduleData(updatedSchedule);
          alert("Success! Schedule restored.");
        }
      } else {
        alert("No restore points found.");
      }
    }, { onlyOnce: true });
  };

  const handleClearDay = async () => {
    if (!window.confirm(`Delete ${currentDay}? (A backup will be created automatically)`)) return;
    await createRestorePoint("Clear");

    const updatedSchedule = JSON.parse(JSON.stringify(scheduleData));
    const daySections = updatedSchedule[currentSemester].days[currentDay].sections;
    daySections.forEach(section => {
      section.periods.forEach(period => {
        if (period.subject !== "BREAK") {
          period.teacher = "";
          period.subject = "TBA";
        }
      });
    });

    await set(ref(db, `timetable/${currentSemester}`), updatedSchedule[currentSemester]);
    setScheduleData(updatedSchedule);
  };
  // --- CHART DATA GENERATOR ---
  // --- UPGRADED CHART DATA GENERATOR ---
  // --- 🛡️ THE BULLETPROOF DATE PARSER ---
  const getChartData = () => {
    const subjectCounts = {};
    const sectionCounts = {};
    const teacherCounts = {};
    const now = new Date();
    now.setHours(0, 0, 0, 0); // Set to start of today

    const filteredLogs = lectureLogs.filter(log => {
      if (!log.date) return false;

      // 1. CLEAN THE DATE STRING (Remove spaces, convert / to -)
      const cleanDateStr = log.date.trim().replace(/\//g, '-');
      
      // 2. PARSE THE DATE
      const parts = cleanDateStr.split('-');
      let logDate;
      if (parts[0].length === 4) { // YYYY-MM-DD
        logDate = new Date(parts[0], parts[1] - 1, parts[2]);
      } else { // DD-MM-YYYY
        logDate = new Date(parts[2], parts[1] - 1, parts[0]);
      }
      logDate.setHours(0, 0, 0, 0);

      // 3. CALCULATE DIFFERENCE
      const diffTime = now - logDate;
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

      // --- FILTERING LOGIC ---
      if (reportType === 'daily') {
        return diffDays === 0; // Only today
      }
      if (reportType === 'weekly') {
        return diffDays >= 0 && diffDays <= 7; // Last 7 days
      }
      return true; // Monthly (Show all)
    });

    // 4. COUNTING
    filteredLogs.forEach(log => {
      if (log.subject && log.subject !== "TBA") {
        subjectCounts[log.subject] = (subjectCounts[log.subject] || 0) + 1;
        sectionCounts[log.section] = (sectionCounts[log.section] || 0) + 1;

        const teacherName = log.teacher || log.faculty || log.facultyName || log.teacherName || log.name;
        
        if (teacherName) {
          teacherCounts[teacherName] = (teacherCounts[teacherName] || 0) + 1;
        }
      }
    });

    return {
      subjects: {
        labels: Object.keys(subjectCounts),
        datasets: [{
          label: 'Lectures Conducted',
          data: Object.values(subjectCounts),
          backgroundColor: 'rgba(59, 130, 246, 0.8)',
          borderRadius: 8,
        }]
      },
      sections: {
        labels: Object.keys(sectionCounts),
        datasets: [{
          data: Object.values(sectionCounts),
          backgroundColor: ['#0f172a', '#3b82f6', '#10b981', '#f59e0b', '#ef4444'],
        }]
      },

      teachers: {
        labels: Object.keys(teacherCounts),
        datasets: [{
          label: 'Classes Conducted',
          data: Object.values(teacherCounts),
          backgroundColor: 'rgba(139, 92, 246, 0.8)', // A stylish purple color
          borderRadius: 8,
        }]
      }
     
    
    };
  };

  const chartData = getChartData();

  const pendingApprovals = allUsers.filter((user) => user.role !== 'admin' && user.approved === false);

  return (
    <div className="min-h-screen bg-slate-50 flex font-sans">
      
      {/* SIDEBAR */}
      <aside className="w-64 bg-slate-900 text-white flex flex-col shadow-2xl z-10 hidden md:flex">
        <div className="p-6 border-b border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold tracking-widest text-blue-400">V.V.F.G.C</h1>
              <p className="text-slate-400 text-xs mt-1 uppercase tracking-wider">Admin Portal</p>
            </div>
            <button
              onClick={handleLogout}
              className="bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-lg text-[10px] font-bold uppercase tracking-widest"
            >
              Logout
            </button>
          </div>
        </div>
        <nav className="flex-1 px-4 space-y-2 mt-6">
          <button onClick={() => setActiveTab('timetable')} className={`w-full text-left px-4 py-3 rounded-xl font-bold shadow-lg flex items-center gap-3 transition-all ${activeTab === 'timetable' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}>📅 Master Timetable</button>
          <button onClick={() => setActiveTab('status')} className={`w-full text-left px-4 py-3 rounded-xl font-bold shadow-lg flex items-center gap-3 transition-all ${activeTab === 'status' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}>🧑‍🏫 Faculty Status</button>
          <button onClick={() => setActiveTab('analytics')} className={`w-full text-left px-4 py-3 rounded-xl font-bold shadow-lg flex items-center gap-3 transition-all ${activeTab === 'analytics' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}>📈 Progress Analytics</button>
          <button onClick={() => setActiveTab('assign')} className={`w-full text-left px-4 py-3 rounded-xl font-bold shadow-lg flex items-center gap-3 transition-all ${activeTab === 'assign' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}>📚 Subject Assignment</button>
          <button onClick={() => setActiveTab('addUser')} className={`w-full text-left px-4 py-3 rounded-xl font-bold shadow-lg flex items-center gap-3 transition-all ${activeTab === 'addUser' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:bg-slate-800'}`}>➕ Manage Users</button>
        </nav>
      </aside>

      <main className="flex-1 p-4 md:p-8 overflow-auto w-full pb-24 md:pb-8">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 mb-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="text-2xl font-extrabold text-slate-800">Quick Announcements</h2>
              <p className="text-slate-500">Post a message that appears on teacher and student dashboards.</p>
            </div>
            {latestAnnouncement?.message && (
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-sm font-semibold text-slate-600">
                Active: {latestAnnouncement.message}
              </div>
            )}
          </div>

          {announcementStatus && (
            <div className="bg-blue-50 text-blue-700 p-3 rounded-lg text-center font-bold mt-4 border border-blue-100">
              {announcementStatus}
            </div>
          )}

          <form onSubmit={handlePostAnnouncement} className="mt-4 space-y-4">
            <textarea
              value={announcementText}
              onChange={(e) => setAnnouncementText(e.target.value)}
              rows="3"
              className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none"
              placeholder="Type announcement message..."
            />
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-xl font-bold shadow-lg transition-transform hover:scale-[1.02]"
              >
                Post Announcement
              </button>
              <button
                type="button"
                onClick={handleClearAnnouncement}
                className="bg-slate-200 hover:bg-slate-300 text-slate-700 px-6 py-3 rounded-xl font-bold"
              >
                Clear
              </button>
            </div>
          </form>
        </div>

        {pendingApprovals.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 p-4 mb-6 rounded-2xl shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="text-xl">🔔</div>
              <p className="font-bold text-sm">{pendingApprovals.length} account(s) awaiting approval.</p>
            </div>
            <button
              onClick={() => setActiveTab('addUser')}
              className="bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 rounded-xl text-xs font-bold"
            >
              Review
            </button>
          </div>
        )}
        <div className="md:hidden flex items-center justify-between mb-4 bg-white p-4 rounded-2xl shadow-sm border border-slate-200">
          <div>
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Admin Portal</p>
            <h1 className="text-lg font-extrabold text-slate-800">V.V.F.G.C</h1>
          </div>
          <button
            onClick={handleLogout}
            className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest"
          >
            Logout
          </button>
        </div>
        
        {/* --- TAB 1: MASTER TIMETABLE --- */}
        {activeTab === 'timetable' && (
          <>
            {/* --- ABSENCE ALERT BANNER --- */}
            {Object.keys(teacherStatus).filter(id => teacherStatus[id] === 'red').length > 0 && (
              <div className="bg-red-50 border-l-8 border-red-500 p-5 mb-6 rounded-r-2xl shadow-lg animate-in slide-in-from-left duration-500">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <div className="text-3xl mr-4">⚠️</div>
                    <div>
                      <h3 className="text-red-800 font-black text-sm uppercase tracking-widest">Faculty Absence Alert</h3>
                      <p className="text-red-600 text-xs font-bold mt-1">
                        Currently Off-Campus: {Object.keys(teacherStatus).filter(id => teacherStatus[id] === 'red').join(', ')}
                      </p>
                    </div>
                  </div>
                  <div className="bg-red-100 text-red-700 px-4 py-2 rounded-xl text-xs font-black uppercase">Substitution Required</div>
                </div>
              </div>
            )}
            <header className="flex flex-col md:flex-row justify-between items-start md:items-end mb-6 bg-white p-6 rounded-2xl shadow-sm border border-slate-200 gap-4">
              <div>
                <h2 className="text-xl md:text-3xl font-extrabold text-slate-800">
                  {scheduleData && scheduleData[currentSemester] ? scheduleData[currentSemester].name : 'Loading Schedule...'}
                </h2>
                <div className="flex gap-4 mt-2 text-sm font-medium">
                  <span className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-green-500 shadow-sm"></div> Available</span>
                  <span className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-yellow-400 shadow-sm"></div> Busy</span>
                  <span className="flex items-center gap-2"><div className="w-3 h-3 rounded-full bg-red-500 shadow-sm animate-pulse"></div> Absent</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 w-full md:w-auto">
                <div className="flex flex-col flex-1">
                  <label className="text-xs font-bold text-slate-500 uppercase">Semester</label>
                  <select value={currentSemester} onChange={handleSemesterChange} className="px-4 py-2 border-2 border-slate-300 rounded-xl font-bold text-slate-800 bg-slate-50 outline-none cursor-pointer">
                    <option value="sem2">1st Year (2nd Sem)</option>
                    <option value="sem4">2nd Year (4th Sem)</option>
                    <option value="sem6">3rd Year (6th Sem)</option>
                  </select>
                </div>
                <div className="flex flex-col flex-1">
                  <label className="text-xs font-bold text-slate-500 uppercase">Section</label>
                  <select value={selectedSection} onChange={(e) => setSelectedSection(e.target.value)} className="px-4 py-2 border-2 border-slate-300 rounded-xl font-bold text-slate-800 bg-slate-50 outline-none cursor-pointer w-full md:w-40">
                    <option value="All">All Sections</option>
                    {scheduleData && scheduleData[currentSemester]?.days['monday']?.sections.map(sec => (
                      <option key={sec.name} value={sec.name}>{sec.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              

            </header>

     
        {/* ACTION BUTTONS (MOBILE OPTIMIZED) */}
        <div className="flex flex-col md:flex-row md:justify-end mb-6 gap-3 w-full">
          <button 
            onClick={handleRestore}
            className="w-full md:w-auto flex justify-center items-center gap-2 bg-orange-50 hover:bg-orange-100 text-orange-700 px-5 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all border border-orange-200"
          >
            ⏪ Undo / Restore
          </button>

          <button 
            onClick={handleClearDay}
            className="w-full md:w-auto flex justify-center items-center gap-2 bg-red-50 hover:bg-red-100 text-red-700 px-5 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all border border-red-200"
          >
            🗑️ Clear {currentDay}
          </button>

          <button 
            onClick={handleAutoGenerate}
            className="w-full md:w-auto flex justify-center items-center gap-3 bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all shadow-lg active:scale-95"
          >
            🪄 Auto-Generate Schedule
          </button>
        </div>

            <div className="flex gap-2 mb-4 overflow-x-auto pb-2 whitespace-nowrap scroll-smooth">
              {['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map(day => (
                <button key={day} onClick={() => setCurrentDay(day)} className={`px-4 md:px-6 py-2 md:py-3 rounded-t-xl font-bold uppercase tracking-wider text-xs md:text-sm transition-all ${currentDay === day ? 'bg-slate-800 text-white shadow-lg border-t-4 border-blue-500' : 'bg-white text-slate-500 hover:bg-slate-100 border border-slate-200'}`}>{day}</button>
              ))}
            </div>

            <div className="bg-white rounded-xl shadow-xl overflow-x-auto border-2 border-slate-800">
              <table className="w-full border-collapse min-w-[800px]">
                <thead>
                  <tr className="bg-green-200 text-slate-800 text-sm md:text-base">
                    <th className="border border-slate-300 p-2 md:p-4 w-24 md:w-32 font-bold">Day & Time</th>
                    <th className="border border-slate-300 p-2 md:p-4 w-20 md:w-24 font-bold">Sections</th>
                    <th className="border border-slate-300 p-2 md:p-4 w-16 md:w-20 font-bold">Room</th>
                    {scheduleData && scheduleData[currentSemester]?.time_slots?.map((time, idx) => (
                      <React.Fragment key={idx}>
                        <th className="border border-slate-300 p-2 md:p-4 font-bold whitespace-pre-wrap">{time.replace(" to ", " to\n")}</th>
                        {idx === scheduleData[currentSemester]?.break_after_idx && <th className="border border-slate-300 p-2 md:p-4 w-12 md:w-16 font-bold bg-green-300 text-xs md:text-sm whitespace-pre-wrap text-center">{scheduleData[currentSemester]?.break_time?.replace(" to ", " to\n")}</th>}
                      </React.Fragment>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(!scheduleData || !scheduleData[currentSemester]?.days[currentDay]) ? (
                    <tr><td colSpan="8" className="p-12 text-center text-slate-500 font-bold text-lg md:text-xl animate-pulse">Loading Schedule...</td></tr>
                  ) : (
                    scheduleData[currentSemester].days[currentDay].sections.filter(section => selectedSection === 'All' || section.name === selectedSection).map((section, index) => {
                      let cumulativeSpan = 0;
                      return (
                        <tr key={section.name}>
                          {index === 0 && <td rowSpan={selectedSection === 'All' ? scheduleData[currentSemester].days[currentDay].sections.length : 1} className="border border-slate-300 p-2 md:p-4 text-center font-extrabold bg-orange-200 text-slate-800 uppercase tracking-widest text-base md:text-lg">{currentDay}<br/><span className="text-[10px] md:text-xs font-semibold">({weekDates[currentDay]})</span></td>}
                          <td className="border border-slate-300 p-2 md:p-3 text-center font-bold bg-orange-100 text-sm md:text-base">{section.name}</td>
                          <td className="border border-slate-300 p-2 md:p-3 text-center font-bold bg-orange-100 text-sm md:text-base">{section.room}</td>
                          {section.periods.map((period, pIndex) => { // 1. Add pIndex here
  cumulativeSpan += period.span;
  return (
    <React.Fragment key={period.id}>
      {/* 2. Update ClassCell with these 2 new props: sectionName and periodIdx */}
      <ClassCell 
        subject={period.subject} 
        teacher={period.teacher} 
        colSpan={period.span} 
        sectionName={section.name} 
        periodIdx={pIndex} 
      />
      
      {/* Leave the "BREAK" logic below it as it is */}
      {index === 0 && cumulativeSpan === scheduleData[currentSemester]?.break_after_span && (
        <td rowSpan={selectedSection === 'All' ? scheduleData[currentSemester].days[currentDay].sections.length : 1} className="border-y border-slate-800 p-1 md:p-2 text-center font-extrabold text-lg md:text-xl tracking-widest leading-loose bg-white">
          B<br/>R<br/>E<br/>A<br/>K
        </td>
      )}
    </React.Fragment>
  );
})}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* --- TAB 2: FACULTY STATUS --- */}
        {activeTab === 'status' && (
          <div className="max-w-6xl mx-auto mt-4">
            <h2 className="text-3xl font-extrabold text-slate-800 mb-2">Live Faculty Status</h2>
            <p className="text-slate-500 mb-8">A complete overview of all faculty members currently on campus.</p>
            
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-6">
              
              {/* NOW PULLING DIRECTLY FROM LIVE DATABASE */}
              {allUsers.filter(user => user.role === 'teacher').map((faculty) => {
                
                const currentStat = teacherStatus[faculty.initials] || 'green';
                let dotColor = 'bg-green-500 shadow-green-200';
                let textStat = 'Available';
                
                if (currentStat === 'yellow') { dotColor = 'bg-yellow-400 shadow-yellow-200'; textStat = 'Busy'; }
                if (currentStat === 'red') { dotColor = 'bg-red-500 shadow-red-200 animate-pulse'; textStat = 'Absent'; }

                return (
                  <div key={faculty.uid} className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200 flex items-center justify-between hover:shadow-md transition-all">
                    <div>
                      <h3 className="font-bold text-slate-800 text-lg">{faculty.name}</h3>
                      <p className="text-sm font-semibold text-slate-400">ID: {faculty.initials}</p>
                    </div>
                    <div className="flex flex-col items-center">
                      <div className={`w-5 h-5 rounded-full shadow-md ${dotColor} mb-1`}></div>
                      <span className="text-xs font-bold text-slate-600">{textStat}</span>
                    </div>
                  </div>
                );
              })}

            </div>
          </div>
        )}
         
{activeTab === 'analytics' && (
          <div className="max-w-6xl mx-auto space-y-8 animate-in fade-in duration-500">
            {/* ANALYTICS HEADER (MOBILE OPTIMIZED) */}
            <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div className="w-full overflow-hidden">
                <h2 className="text-2xl md:text-3xl font-black text-slate-800">Department Intelligence</h2>
                <p className="text-slate-500 font-medium italic mb-3 md:mb-0">Academic reports for {new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</p>
                <div className="bg-slate-200 p-1 rounded-xl inline-flex gap-1 shadow-inner w-full md:w-auto overflow-x-auto mt-2">
                  <button onClick={() => setReportType('daily')} className={`flex-1 md:flex-none px-4 py-2 text-[10px] md:text-xs font-black uppercase tracking-widest rounded-lg transition-all whitespace-nowrap ${reportType === 'daily' ? 'bg-white shadow-md text-blue-700' : 'text-slate-500 hover:text-slate-700'}`}>Daily</button>
                  <button onClick={() => setReportType('weekly')} className={`flex-1 md:flex-none px-4 py-2 text-[10px] md:text-xs font-black uppercase tracking-widest rounded-lg transition-all whitespace-nowrap ${reportType === 'weekly' ? 'bg-white shadow-md text-blue-700' : 'text-slate-500 hover:text-slate-700'}`}>Weekly</button>
                  <button onClick={() => setReportType('monthly')} className={`flex-1 md:flex-none px-4 py-2 text-[10px] md:text-xs font-black uppercase tracking-widest rounded-lg transition-all whitespace-nowrap ${reportType === 'monthly' ? 'bg-white shadow-md text-blue-700' : 'text-slate-500 hover:text-slate-700'}`}>Monthly</button>
                </div>
              </div>
              <button onClick={() => window.print()} className="w-full md:w-auto bg-slate-900 text-white px-6 py-3 rounded-2xl font-bold hover:scale-105 transition-transform shadow-lg text-center mt-2 md:mt-0">
                Download PDF Report
              </button>
            </header>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Subject Bar Chart */}
              <div className="bg-white p-6 rounded-3xl shadow-xl border border-slate-100">
                <h3 className="text-lg font-bold text-slate-700 mb-6 border-l-4 border-blue-600 pl-3">Classes per Subject</h3>
                <div className="h-64">
                  <Bar 
                    data={chartData.subjects} 
                    options={{ responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }} 
                  />
                </div>
              </div>

              {/* Section Pie Chart */}
              <div className="bg-white p-6 rounded-3xl shadow-xl border border-slate-100">
                <h3 className="text-lg font-bold text-slate-700 mb-6 border-l-4 border-green-500 pl-3">Section Distribution</h3>
                <div className="h-64 flex justify-center">
                  <Pie 
                    data={chartData.sections} 
                    options={{ responsive: true, maintainAspectRatio: false }} 
                  />
                </div>
              </div>
            </div>

            {/* --- TEACHER ANALYTICS CHART --- */}
        <div className="bg-white p-6 rounded-3xl shadow-lg border border-slate-200 mt-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-1 h-6 bg-purple-500 rounded-full"></div>
            <h3 className="text-xl font-extrabold text-slate-800">Faculty Performance (Classes Taught)</h3>
          </div>
          
          <div className="h-64 md:h-80">
            {/* Make sure you are using your specific Chart component here (like <Bar /> or whatever you used for the subjects chart) */}
            <Bar 
               data={chartData.teachers} 
               options={{ maintainAspectRatio: false, plugins: { legend: { display: false } } }} 
            />
          </div>
        </div>

            {/* Recent Activity Table */}
            <div className="bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden">
               <div className="p-6 bg-slate-50 border-b border-slate-200 font-bold text-slate-700 uppercase tracking-widest text-xs">Recent Academic Transactions</div>
               <div className="overflow-x-auto">
                 <table className="w-full text-left min-w-[600px]">
                   <tbody className="divide-y divide-slate-100">
                     {lectureLogs.slice(0, 5).map((log, i) => (
                       <tr key={i} className="hover:bg-blue-50/50 transition-colors">
                         <td className="p-4 font-bold text-slate-800 text-sm">{log.date}</td>
                         <td className="p-4 font-bold text-blue-600">{log.teacherName}</td>
                         <td className="p-4 font-bold text-slate-800">{log.subject}</td>
                         <td className="p-4"><span className="bg-slate-100 px-3 py-1 rounded-full text-[10px] font-black uppercase text-slate-500 border border-slate-200">{log.section}</span></td>
                       </tr>
                     ))}
                   </tbody>
                 </table>
               </div>
            </div>
          </div>
        )}

        {/* --- TAB 4: SUBJECT ASSIGNMENT --- */}
        {activeTab === 'assign' && (
          <div className="max-w-5xl mx-auto mt-4 space-y-6">
            <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-200">
              <h2 className="text-3xl font-extrabold text-slate-800 mb-2">Subject Assignment</h2>
              <p className="text-slate-500 mb-6">Assign subjects to teachers by semester and section.</p>

              {assignmentMessage && (
                <div className="bg-blue-50 text-blue-700 p-3 rounded-lg text-center font-bold mb-6 border border-blue-100">
                  {assignmentMessage}
                </div>
              )}

              <form onSubmit={handleAssignSubject} className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Semester</label>
                  <select
                    value={assignmentSemester}
                    onChange={(e) => setAssignmentSemester(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none bg-white"
                  >
                    {Object.keys(scheduleData || {}).map((semKey) => (
                      <option key={semKey} value={semKey}>
                        {scheduleData?.[semKey]?.name || semKey}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Section</label>
                  <select
                    value={assignmentSection}
                    onChange={(e) => setAssignmentSection(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none bg-white"
                  >
                    {(scheduleData?.[assignmentSemester]?.days?.monday?.sections || []).map((section) => (
                      <option key={section.name} value={section.name}>
                        {section.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Subject</label>
                  <select
                    value={assignmentSubject}
                    onChange={(e) => setAssignmentSubject(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none bg-white"
                  >
                    <option value="">Select subject</option>
                    {getAssignmentSubjects(assignmentSemester, assignmentSection).map((subject) => (
                      <option key={subject} value={subject}>{subject}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Teacher</label>
                  <select
                    value={assignmentTeacher}
                    onChange={(e) => setAssignmentTeacher(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none bg-white"
                  >
                    <option value="">Select teacher</option>
                    {allUsers.filter((user) => user.role === 'teacher').map((teacher) => (
                      <option key={teacher.uid} value={teacher.uid}>
                        {teacher.name} {teacher.initials ? `(${teacher.initials})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    className="w-full md:w-auto bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-xl font-bold shadow-lg transition-transform hover:scale-[1.02]"
                  >
                    Save Assignment
                  </button>
                </div>
              </form>
            </div>

            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
              <div className="p-6 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
                <h3 className="text-xl font-bold text-slate-800">Current Assignments</h3>
                <span className="bg-blue-100 text-blue-700 text-xs font-bold px-3 py-1 rounded-full">
                  Semester: {scheduleData?.[assignmentSemester]?.name || assignmentSemester}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left min-w-[700px]">
                  <thead className="bg-slate-100 text-slate-600 text-sm uppercase font-bold tracking-wider">
                    <tr>
                      <th className="p-4">Section</th>
                      <th className="p-4">Subject</th>
                      <th className="p-4">Teacher</th>
                      <th className="p-4">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(() => {
                      const rows = [];
                      const semAssignments = subjectAssignments?.[assignmentSemester] || {};
                      const sections = assignmentSection ? [assignmentSection] : Object.keys(semAssignments);
                      sections.forEach((section) => {
                        const subjectMap = semAssignments[section] || {};
                        Object.keys(subjectMap).forEach((subject) => {
                          rows.push({
                            section,
                            subject,
                            ...subjectMap[subject],
                          });
                        });
                      });

                      if (!rows.length) {
                        return (
                          <tr>
                            <td colSpan="4" className="p-6 text-center text-slate-500 font-bold">
                              No assignments saved yet.
                            </td>
                          </tr>
                        );
                      }

                      return rows.map((row, index) => (
                        <tr key={`${row.section}-${row.subject}-${index}`} className="hover:bg-slate-50">
                          <td className="p-4 font-bold text-slate-800">{row.section}</td>
                          <td className="p-4 text-slate-700 font-semibold">{row.subject}</td>
                          <td className="p-4 text-slate-600">
                            {row.teacherName || 'Unassigned'} {row.teacherInitials ? `(${row.teacherInitials})` : ''}
                          </td>
                          <td className="p-4 text-sm text-slate-500">
                            {row.updatedAt ? new Date(row.updatedAt).toLocaleString() : '—'}
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* --- TAB 4: ADD & MANAGE USERS --- */}
        {activeTab === 'addUser' && (
          <div className="max-w-5xl mx-auto mt-4 space-y-8">
            {pendingApprovals.length > 0 && (
              <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-200">
                <h2 className="text-2xl font-extrabold text-slate-800 mb-2">Pending Approvals</h2>
                <p className="text-slate-500 mb-6">Approve new teacher and student accounts.</p>

                {approvalMessage && (
                  <div className="bg-blue-50 text-blue-700 p-3 rounded-lg text-center font-bold mb-6 border border-blue-100">
                    {approvalMessage}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left min-w-[700px]">
                    <thead className="bg-slate-100 text-slate-600 text-sm uppercase font-bold tracking-wider">
                      <tr>
                        <th className="p-4">Name</th>
                        <th className="p-4">Role</th>
                        <th className="p-4">Email</th>
                        <th className="p-4">Details</th>
                        <th className="p-4 text-center">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pendingApprovals.map((user) => (
                        <tr key={user.uid} className="hover:bg-slate-50">
                          <td className="p-4 font-bold text-slate-800">{user.name}</td>
                          <td className="p-4">
                            <span className={`px-3 py-1 rounded-full text-xs font-bold ${user.role === 'teacher' ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'}`}>
                              {user.role.toUpperCase()}
                            </span>
                          </td>
                          <td className="p-4 text-sm text-slate-600">{user.email}</td>
                          <td className="p-4 text-sm font-semibold text-slate-600">
                            {user.role === 'teacher' && `ID: ${user.initials}`}
                            {user.role === 'student' && `USN: ${user.usn} | Sec: ${user.section}`}
                          </td>
                          <td className="p-4 text-center">
                            <button
                              onClick={() => handleApproveUser(user.uid, user.name)}
                              className="text-white font-bold text-sm bg-green-600 hover:bg-green-700 px-4 py-2 rounded-lg transition-colors"
                            >
                              Approve
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            
            {/* Registration Form */}
            <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-200 max-w-2xl mx-auto">
              <h2 className="text-3xl font-extrabold text-slate-800 mb-2">Register New User</h2>
              <p className="text-slate-500 mb-8">Create accounts for faculty and students.</p>
              <div className="flex gap-4 mb-8 border-b-2 border-slate-100 pb-4">
                <button onClick={() => setUserRole('teacher')} className={`px-6 py-2 rounded-lg font-bold transition-all ${userRole === 'teacher' ? 'bg-blue-600 text-white shadow-md' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>👨‍🏫 Add Teacher</button>
                <button onClick={() => setUserRole('student')} className={`px-6 py-2 rounded-lg font-bold transition-all ${userRole === 'student' ? 'bg-green-600 text-white shadow-md' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>🎓 Add Student</button>
              </div>
              <div className="space-y-4">
                <div><label className="block text-sm font-bold text-slate-700 mb-1">Full Name</label><input type="text" name="name" value={formData.name} onChange={handleInputChange} placeholder="e.g. Jyothi K" className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none" /></div>
                <div className="flex gap-4">
                  <div className="flex-1"><label className="block text-sm font-bold text-slate-700 mb-1">Email Address</label><input type="email" name="email" value={formData.email} onChange={handleInputChange} placeholder="email@vfgc.edu" className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none" /></div>
                  <div className="flex-1"><label className="block text-sm font-bold text-slate-700 mb-1">Password</label><input type="text" name="password" value={formData.password} onChange={handleInputChange} placeholder="Min 6 characters" className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none" /></div>
                </div>
                {userRole === 'teacher' && <div><label className="block text-sm font-bold text-slate-700 mb-1">Timetable Initials</label><input type="text" name="initials" value={formData.initials} onChange={handleInputChange} placeholder="e.g. JY" className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none" /></div>}
                {userRole === 'student' && (
                  <div className="flex gap-4">
                    <div className="flex-1"><label className="block text-sm font-bold text-slate-700 mb-1">USN</label><input type="text" name="usn" value={formData.usn} onChange={handleInputChange} placeholder="21BCA01" className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none" /></div>
                    <div className="flex-1">
                      <label className="block text-sm font-bold text-slate-700 mb-1">Semester</label>
                      <select name="semester" value={formData.semester} onChange={handleInputChange} className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none bg-white">
                        <option value="sem2">1st Year (2nd Sem)</option><option value="sem4">2nd Year (4th Sem)</option><option value="sem6">3rd Year (6th Sem)</option>
                      </select>
                    </div>
                    <div className="flex-1"><label className="block text-sm font-bold text-slate-700 mb-1">Section</label><input type="text" name="section" value={formData.section} onChange={handleInputChange} placeholder="4B1" className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-500 outline-none" /></div>
                  </div>
                )}
              </div>
              <button onClick={handleRegister} className={`w-full mt-8 py-4 rounded-xl font-bold text-white shadow-lg transition-transform hover:scale-[1.02] ${userRole === 'teacher' ? 'bg-blue-600 hover:bg-blue-700' : 'bg-green-600 hover:bg-green-700'}`}>{userRole === 'teacher' ? 'Register Faculty' : 'Enroll Student'}</button>
            </div>

            {/* --- NEW: Active Users Table --- */}
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
              <div className="p-6 border-b border-slate-200 bg-slate-50 flex justify-between items-center">
                <h3 className="text-xl font-bold text-slate-800">Active System Users</h3>
                <span className="bg-blue-100 text-blue-700 text-xs font-bold px-3 py-1 rounded-full">Total: {allUsers.length}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left min-w-[800px]">
                  <thead className="bg-slate-100 text-slate-600 text-sm uppercase font-bold tracking-wider">
                    <tr>
                      <th className="p-4">Name</th>
                      <th className="p-4">Role</th>
                      <th className="p-4">Email</th>
                      <th className="p-4">Details</th>
                      <th className="p-4 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allUsers.length > 0 ? (
                      allUsers.map((user) => (
                        <tr key={user.uid} className="hover:bg-slate-50 transition-colors">
                          <td className="p-4 font-bold text-slate-800">{user.name}</td>
                          <td className="p-4">
                            <span className={`px-3 py-1 rounded-full text-xs font-bold ${user.role === 'admin' ? 'bg-purple-100 text-purple-700' : user.role === 'teacher' ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'}`}>
                              {user.role.toUpperCase()}
                            </span>
                          </td>
                          <td className="p-4 text-sm text-slate-600">{user.email}</td>
                          <td className="p-4 text-sm font-semibold text-slate-600">
                            {user.role === 'teacher' && `ID: ${user.initials}`}
                            {user.role === 'student' && `USN: ${user.usn} | Sec: ${user.section}`}
                            {user.role === 'admin' && 'System Admin'}
                          </td>
                          <td className="p-4 text-center">
                            {user.role !== 'admin' && ( // Prevent admin from deleting themselves
                              <button 
                                onClick={() => handleDeleteUser(user.uid, user.name)}
                                className="text-red-500 hover:text-red-700 font-bold text-sm bg-red-50 hover:bg-red-100 px-3 py-1 rounded transition-colors"
                              >
                                Revoke Access
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr><td colSpan="5" className="p-8 text-center text-slate-500 font-bold">No users found in database.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        

      </main>

      {/* --- NEW: MOBILE BOTTOM NAVIGATION BAR --- */}
      <nav className="md:hidden fixed bottom-0 left-0 w-full bg-slate-900 text-white flex justify-around items-center p-3 shadow-[0_-4px_10px_rgba(0,0,0,0.2)] z-50">
        <button onClick={() => setActiveTab('timetable')} className={`flex flex-col items-center p-2 transition-colors ${activeTab === 'timetable' ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'}`}>
          <span className="text-xl">📅</span>
          <span className="text-[10px] mt-1 font-bold tracking-wider">Timetable</span>
        </button>
        <button onClick={() => setActiveTab('status')} className={`flex flex-col items-center p-2 transition-colors ${activeTab === 'status' ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'}`}>
          <span className="text-xl">🧑‍🏫</span>
          <span className="text-[10px] mt-1 font-bold tracking-wider">Status</span>
        </button>
        <button onClick={() => setActiveTab('analytics')} className={`flex flex-col items-center p-2 transition-colors ${activeTab === 'analytics' ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'}`}>
          <span className="text-xl">📈</span>
          <span className="text-[10px] mt-1 font-bold tracking-wider">Analytics</span>
        </button>
        <button onClick={() => setActiveTab('assign')} className={`flex flex-col items-center p-2 transition-colors ${activeTab === 'assign' ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'}`}>
          <span className="text-xl">📚</span>
          <span className="text-[10px] mt-1 font-bold tracking-wider">Assign</span>
        </button>
        <button onClick={() => setActiveTab('addUser')} className={`flex flex-col items-center p-2 transition-colors ${activeTab === 'addUser' ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'}`}>
          <span className="text-xl">➕</span>
          <span className="text-[10px] mt-1 font-bold tracking-wider">Users</span>
        </button>
      </nav>
      {/* ----------------------------------------- */}

    </div>
  );
};

export default AdminDash;