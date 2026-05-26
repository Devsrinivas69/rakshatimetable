import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import React, { useEffect, useState } from 'react';
import Login from './pages/Login';
import AdminDash from './pages/AdminDash';
import TeacherDash from './pages/TeacherDash';
import StudentDash from './pages/StudentDash';
import ProtectedRoute from './components/ProtectedRoute'; // <-- Import the Bouncer!

function App() {
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('vvfgc_theme') === 'dark';
  });

  useEffect(() => {
    localStorage.setItem('vvfgc_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  return (
    <Router>
      <div className={`min-h-screen ${darkMode ? 'dark-mode bg-slate-950 text-slate-100' : 'bg-slate-50'}`}>
        <button
          type="button"
          onClick={() => setDarkMode((prev) => !prev)}
          className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-2 rounded-full shadow-lg text-xs font-bold uppercase tracking-widest hover:bg-slate-800"
          aria-label="Toggle dark mode"
        >
          {darkMode ? 'Light Mode' : 'Dark Mode'}
        </button>
        <Routes>
          {/* Login is public, anyone can see it */}
          <Route path="/" element={<Login />} />
          
          {/* Admin Page - Protected! Only Admins allowed. */}
          <Route path="/admin" element={
            <ProtectedRoute allowedRole="admin">
              <AdminDash />
            </ProtectedRoute>
          } />
          
          {/* Teacher Page - Protected! Only Teachers allowed. */}
          <Route path="/teacher" element={
            <ProtectedRoute allowedRole="teacher">
              <TeacherDash />
            </ProtectedRoute>
          } />
          
          {/* Student Page - Protected! Only Students allowed. */}
          <Route path="/student" element={
            <ProtectedRoute allowedRole="student">
              <StudentDash />
            </ProtectedRoute>
          } />
        </Routes>
      </div>
    </Router>
  );
}

export default App;