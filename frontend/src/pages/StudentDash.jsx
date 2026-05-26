import React, { useState, useEffect } from 'react';
import { auth, db } from '../firebase';
import { onAuthStateChanged, signOut, updateEmail, updatePassword } from 'firebase/auth';
import { ref, get, onValue, update } from 'firebase/database';
import { useNavigate } from 'react-router-dom';

const StudentDash = () => {
  const navigate = useNavigate();
  const [studentData, setStudentData] = useState(null);
  const [loading, setLoading] = useState(true);
  
  // Schedule and Status States
  const [todaysClasses, setTodaysClasses] = useState([]);
  const [teacherStatus, setTeacherStatus] = useState({});
  const [systemAlert, setSystemAlert] = useState(null);
  const [activeTab, setActiveTab] = useState('schedule');
  const [profileForm, setProfileForm] = useState({ name: '', email: '', usn: '', semester: 'sem2', section: '', password: '' });
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [isApproved, setIsApproved] = useState(null);
  const [showAllSections, setShowAllSections] = useState(true);

  // --- SMART CLOCK: Get today's day ---
  const getToday = () => {
    const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
    const today = days[new Date().getDay()];
    return (today === 'sunday' || today === 'saturday') ? 'monday' : today;
  };
  const [selectedDay, setSelectedDay] = useState(getToday());

  useEffect(() => {
    // 1. Verify the student logging in
    let unsubscribeProfile = null;
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        const userRef = ref(db, `users/${user.uid}`);
        unsubscribeProfile = onValue(userRef, (snapshot) => {
          if (snapshot.exists()) {
            const profile = snapshot.val();
            const approvedFlag = profile.approved !== false;
            setIsApproved(approvedFlag);
            setStudentData(profile);

            if (!approvedFlag) {
              setLoading(false);
              return;
            }

            // 2. Listen to all faculty statuses so we can show live dots to students!
            const statusRef = ref(db, 'faculty_status');
            onValue(statusRef, (statSnap) => {
              if (statSnap.exists()) setTeacherStatus(statSnap.val());
            });

            // 3. Fetch their semester timetable (all sections)
            fetchMyClasses(profile.semester);
          } else {
            setIsApproved(false);
            setLoading(false);
          }
        });
      } else {
        navigate('/');
      }
    });
    // --- LIVE ALERT LISTENER ---
    const alertRef = ref(db, 'system_alerts/latest');
    const unsubAlerts = onValue(alertRef, (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.val();
        const alertDate = data.timestamp.split('T')[0];
        const todayDate = new Date().toISOString().split('T')[0];
        
        // Only show if the alert was sent today
        if (alertDate === todayDate) {
          setSystemAlert(data.message);
        }
      }
    });

    return () => {
      unsubscribe();
      if (unsubscribeProfile) unsubscribeProfile();
      unsubAlerts(); // This stops the "ear" when you logout
    };
  }, [navigate]);

  useEffect(() => {
    if (studentData) {
      setProfileForm({
        name: studentData.name || '',
        email: studentData.email || auth.currentUser?.email || '',
        usn: studentData.usn || '',
        semester: studentData.semester || 'sem2',
        section: studentData.section || '',
        password: '',
      });
    }
  }, [studentData]);

  const fetchMyClasses = async (semester) => {
    
    const timeTableRef = ref(db, `timetable/${semester}`);
    const snapshot = await get(timeTableRef);
    
    if (snapshot.exists()) {
      const semData = snapshot.val();
      
      // We attach the whole schedule to state so we can switch days easily
      setStudentData(prev => ({ ...prev, fullSchedule: semData }));
      
      // Extract today's full semester schedule (all sections)
      extractClassesForDay(semData, getToday(), showAllSections ? null : profileForm.section);
    }
    setLoading(false);
  };

  const extractClassesForDay = (semData, day, sectionName) => {
    if (semData && semData.days[day]) {
      const formattedClasses = [];
      semData.days[day].sections.forEach((section) => {
        if (sectionName && section.name !== sectionName) return;
        // Map the times to the periods based on span for each section
        let timeIndex = 0;
        section.periods.forEach((period) => {
          const timeString = semData.time_slots[timeIndex] || "Time Varies";
          timeIndex += period.span; // advance the clock based on how long the class is
          formattedClasses.push({
            ...period,
            time: timeString,
            room: section.room,
            section: section.name,
          });
        });
      });
      setTodaysClasses(formattedClasses);
    } else {
      setTodaysClasses([]);
    }
  };

  // When a student clicks a different day tab, update the classes shown
  useEffect(() => {
    if (studentData && studentData.fullSchedule) {
      extractClassesForDay(studentData.fullSchedule, selectedDay, showAllSections ? null : studentData.section);
    }
  }, [selectedDay, studentData, showAllSections]);

  const getStatusColor = (teacherCode) => {
    if (!teacherCode) return 'hidden';
    const status = teacherStatus[teacherCode] || 'green';
    if (status === 'green') return 'bg-green-500';
    if (status === 'yellow') return 'bg-yellow-400';
    if (status === 'red') return 'bg-red-500 animate-pulse';
    return 'hidden';
  };

  const handleLogout = () => {
    signOut(auth).then(() => navigate('/'));
  };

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

      await update(ref(db, `users/${user.uid}`), {
        name: profileForm.name,
        email: profileForm.email,
        usn: profileForm.usn,
        semester: profileForm.semester,
        section: profileForm.section,
      });

      setStudentData((prev) => ({
        ...prev,
        name: profileForm.name,
        email: profileForm.email,
        usn: profileForm.usn,
        semester: profileForm.semester,
        section: profileForm.section,
      }));

      fetchMyClasses(profileForm.semester);
      setProfileForm((prev) => ({ ...prev, password: '' }));
      setProfileSuccess('Profile updated successfully.');
    } catch (err) {
      setProfileError(err?.message || 'Failed to update profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  if (loading) return <div className="min-h-screen bg-slate-50 flex items-center justify-center font-bold text-slate-500 text-xl animate-pulse">Loading Student Portal...</div>;

  if (isApproved === false) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center font-sans p-6">
        <div className="bg-white p-8 rounded-2xl shadow-xl border border-slate-200 text-center max-w-md">
          <div className="text-3xl mb-3">⏳</div>
          <h2 className="text-2xl font-extrabold text-slate-800 mb-2">Approval Pending</h2>
          <p className="text-slate-600 mb-6">Your account is awaiting admin approval. You will get access once approved.</p>
          <button
            onClick={handleLogout}
            className="bg-blue-700 hover:bg-blue-800 text-white px-5 py-2 rounded-xl font-bold"
          >
            Logout
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans pb-10">
      
      {/* HEADER */}
      <header className="bg-blue-600 text-white p-6 shadow-xl rounded-b-3xl">
        <div className="flex justify-between items-center max-w-3xl mx-auto">
          <div>
            <h1 className="text-sm text-blue-200 font-bold uppercase tracking-widest mb-1">Student Portal</h1>
            <h2 className="text-2xl md:text-3xl font-extrabold">Hi, {studentData?.name?.split(' ')[0]} 👋</h2>
            <div className="flex gap-3 mt-2 text-sm font-semibold">
              <span className="bg-blue-700 px-3 py-1 rounded-md shadow-inner">USN: {studentData?.usn}</span>
              <span className="bg-blue-700 px-3 py-1 rounded-md shadow-inner">Sec: {studentData?.section}</span>
            </div>
          </div>
          <button onClick={handleLogout} className="bg-blue-800 hover:bg-blue-900 px-4 py-2 rounded-xl transition-colors shadow-md text-sm font-bold">
            Logout
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 mt-6">
        {systemAlert && (
          <div className="bg-indigo-600 text-white p-5 mb-6 rounded-3xl shadow-xl flex items-center justify-between animate-in slide-in-from-top duration-500">
            <div className="flex items-center gap-4">
              <div className="text-2xl animate-pulse">📢</div>
              <div>
                <h4 className="font-black text-[10px] text-indigo-200 uppercase tracking-widest">Student Notice</h4>
                <p className="font-bold text-sm md:text-base">{systemAlert}</p>
              </div>
            </div>
            <button 
              onClick={() => setSystemAlert(null)} 
              className="bg-white/20 hover:bg-white/30 px-4 py-2 rounded-xl text-xs font-bold transition-all"
            >
              Dismiss
            </button>
          </div>
        )}
        <div className="flex gap-2 mb-6">
          <button
            onClick={() => setActiveTab('schedule')}
            className={`flex-1 px-4 py-3 rounded-xl font-bold text-sm transition-all ${activeTab === 'schedule' ? 'bg-slate-900 text-white shadow-md' : 'bg-white text-slate-600 border border-slate-200'}`}
          >
            Schedule
          </button>
          <button
            onClick={() => setActiveTab('profile')}
            className={`flex-1 px-4 py-3 rounded-xl font-bold text-sm transition-all ${activeTab === 'profile' ? 'bg-slate-900 text-white shadow-md' : 'bg-white text-slate-600 border border-slate-200'}`}
          >
            Edit Profile
          </button>
        </div>

        {activeTab === 'schedule' && (
          <div className="bg-white p-6 rounded-3xl shadow-lg border border-slate-200 mb-8">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-extrabold text-slate-800">Your Timetable</h3>
              <div className="flex gap-3 text-[10px] md:text-xs font-bold text-slate-500 bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
              <span className="flex items-center gap-1"><div className="w-2 h-2 bg-green-500 rounded-full"></div> Available</span>
              <span className="flex items-center gap-1"><div className="w-2 h-2 bg-yellow-400 rounded-full"></div> Busy</span>
              <span className="flex items-center gap-1"><div className="w-2 h-2 bg-red-500 rounded-full"></div> Absent</span>
            </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 mb-4">
              <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Section View</span>
              <div className="flex rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setShowAllSections(true)}
                  className={`px-4 py-2 rounded-md text-xs font-bold transition-all ${showAllSections ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
                >
                  All Sections
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllSections(false)}
                  disabled={!studentData?.section}
                  className={`px-4 py-2 rounded-md text-xs font-bold transition-all ${!showAllSections ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'} ${!studentData?.section ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  My Section
                </button>
              </div>
              {studentData?.section && !showAllSections && (
                <span className="text-xs font-bold text-slate-500">Showing {studentData.section}</span>
              )}
            </div>

            {/* DAY SELECTOR */}
            <div className="flex gap-2 overflow-x-auto pb-4 mb-2">
              {['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map(day => (
                <button 
                  key={day} 
                  onClick={() => setSelectedDay(day)}
                  className={`px-5 py-2 rounded-xl font-bold uppercase tracking-wider text-xs whitespace-nowrap transition-all ${selectedDay === day ? 'bg-slate-800 text-white shadow-md' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                >
                  {day}
                </button>
              ))}
            </div>

            {/* TIMETABLE TABLE */}
            {studentData?.fullSchedule?.days?.[selectedDay] ? (
              <div className="bg-white rounded-xl shadow-xl overflow-x-auto border-2 border-slate-800">
                <table className="w-full border-collapse min-w-[1000px]">
                  <thead>
                    <tr className="bg-blue-100 text-slate-800 text-sm md:text-base">
                      <th className="border border-slate-300 p-2 md:p-4 w-24 md:w-32 font-bold">Day & Time</th>
                      <th className="border border-slate-300 p-2 md:p-4 w-20 md:w-24 font-bold">Sections</th>
                      <th className="border border-slate-300 p-2 md:p-4 w-16 md:w-20 font-bold">Room</th>
                      {studentData.fullSchedule.time_slots?.map((time, idx) => (
                        <React.Fragment key={idx}>
                          <th className="border border-slate-300 p-2 md:p-4 font-bold whitespace-pre-wrap">{time.replace(" to ", " to\n")}</th>
                          {idx === studentData.fullSchedule?.break_after_idx && (
                            <th className="border border-slate-300 p-2 md:p-4 w-12 md:w-16 font-bold bg-blue-200 text-xs md:text-sm whitespace-pre-wrap text-center">
                              {studentData.fullSchedule?.break_time?.replace(" to ", " to\n")}
                            </th>
                          )}
                        </React.Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      const dayData = studentData.fullSchedule.days[selectedDay];
                      const sections = dayData.sections.filter(section => showAllSections || section.name === studentData.section);
                      if (!sections.length) {
                        return (
                          <tr>
                            <td colSpan="8" className="p-12 text-center text-slate-500 font-bold text-lg md:text-xl">
                              No classes scheduled for {selectedDay}.
                            </td>
                          </tr>
                        );
                      }
                      return sections.map((section, index) => {
                        let cumulativeSpan = 0;
                        return (
                          <tr key={section.name}>
                            {index === 0 && (
                              <td
                                rowSpan={sections.length}
                                className="border border-slate-300 p-2 md:p-4 text-center font-extrabold bg-blue-200 text-slate-800 uppercase tracking-widest text-base md:text-lg"
                              >
                                {selectedDay}
                              </td>
                            )}
                            <td className="border border-slate-300 p-2 md:p-4 text-center font-bold bg-blue-50 text-sm md:text-base">{section.name}</td>
                            <td className="border border-slate-300 p-2 md:p-4 text-center font-bold bg-blue-50 text-sm md:text-base">{section.room}</td>
                            {section.periods.map((period, pIndex) => {
                              cumulativeSpan += period.span;
                              return (
                                <React.Fragment key={period.id || `${section.name}-${pIndex}`}>
                                  <td colSpan={period.span} className="border border-slate-300 p-3 md:p-4 text-center bg-white relative group min-w-[120px]">
                                    <div className="font-bold text-slate-800 text-sm md:text-base">{period.subject}</div>
                                    {period.teacher && (
                                      <div className="text-sm md:text-base font-semibold text-slate-600">({period.teacher})</div>
                                    )}
                                    <div className={`absolute top-2 right-2 w-3 h-3 rounded-full shadow-md ${getStatusColor(period.teacher)}`}></div>
                                  </td>
                                  {index === 0 && cumulativeSpan === studentData.fullSchedule?.break_after_span && (
                                    <td rowSpan={sections.length} className="border-y border-slate-800 p-1 md:p-2 text-center font-extrabold text-lg md:text-xl tracking-widest leading-loose bg-white">
                                      B<br/>R<br/>E<br/>A<br/>K
                                    </td>
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-10 text-center bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200">
                <div className="text-4xl mb-3">🎉</div>
                <p className="text-slate-500 font-bold">No classes scheduled for {selectedDay}!</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'profile' && (
          <div className="bg-white p-6 rounded-3xl shadow-lg border border-slate-200">
            <h3 className="text-2xl font-extrabold text-slate-800 mb-2">Edit Profile</h3>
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
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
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
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">USN</label>
                <input
                  type="text"
                  name="usn"
                  value={profileForm.usn}
                  onChange={handleProfileChange}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Semester</label>
                <select
                  name="semester"
                  value={profileForm.semester}
                  onChange={handleProfileChange}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                  required
                >
                  <option value="sem2">1st Year (2nd Sem)</option>
                  <option value="sem4">2nd Year (4th Sem)</option>
                  <option value="sem6">3rd Year (6th Sem)</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Section</label>
                <input
                  type="text"
                  name="section"
                  value={profileForm.section}
                  onChange={handleProfileChange}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">New Password (optional)</label>
                <input
                  type="password"
                  name="password"
                  value={profileForm.password}
                  onChange={handleProfileChange}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                />
              </div>
              <button
                type="submit"
                disabled={profileSaving}
                className="w-full bg-blue-700 hover:bg-blue-800 text-white font-bold py-3.5 rounded-xl shadow-lg transition-all active:scale-95 disabled:opacity-70"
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

export default StudentDash;