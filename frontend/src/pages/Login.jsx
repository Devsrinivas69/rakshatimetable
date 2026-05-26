import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { auth } from "../firebase";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";

const Login = () => {
  const [email, setEmail] = useState("raksha1826@gmail.com");
  const [password, setPassword] = useState("raksha@2005");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeRole, setActiveRole] = useState("admin");
  const [mode, setMode] = useState("login");
  const [registerData, setRegisterData] = useState({
    name: "",
    email: "",
    password: "",
    initials: "",
    teachingSemester: "sem2",
    subjects: "",
    usn: "",
    semester: "sem2",
    section: "",
  });
  const navigate = useNavigate();

  const roleLabel = {
    admin: "Admin",
    teacher: "Teacher",
    student: "Student",
  };

  const handleRoleChange = (role) => {
    setActiveRole(role);
    setMode("login");
    setError("");
    setSuccess("");
  };

  const handleRegisterChange = (e) => {
    const { name, value } = e.target;
    setRegisterData((prev) => ({ ...prev, [name]: value }));
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      // 1. Log into Firebase Auth
      const userCredential = await signInWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;

      // 2. Ask our Python Server for this user's role
      const response = await fetch("http://127.0.0.1:5000/api/verify-user", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: user.uid }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to verify user role");
      }

      // 3. Enforce correct portal selection, then send them to the dashboard
      if (data.role !== activeRole) {
        await signOut(auth);
        throw new Error(`This account is registered as ${roleLabel[data.role] || data.role}. Please select that portal.`);
      }

      if (data.role === "admin") navigate("/admin");
      else if (data.role === "teacher") navigate("/teacher");
      else if (data.role === "student") navigate("/student");
      else throw new Error("Invalid role assigned");

    } catch (err) {
      setError(err?.message || "Invalid Email or Password. Try again.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setLoading(true);

    try {
      const response = await fetch("http://127.0.0.1:5000/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: activeRole,
          name: registerData.name,
          email: registerData.email,
          password: registerData.password,
          approved: false,
          initials: activeRole === "teacher" ? registerData.initials : undefined,
          teachingSemester: activeRole === "teacher" ? registerData.teachingSemester : undefined,
          subjects: activeRole === "teacher" ? registerData.subjects : undefined,
          usn: activeRole === "student" ? registerData.usn : undefined,
          semester: activeRole === "student" ? registerData.semester : undefined,
          section: activeRole === "student" ? registerData.section : undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok || !data?.success) {
        throw new Error(data?.error || "Registration failed.");
      }

      setSuccess("Account created. You can log in now.");
      setEmail(registerData.email);
      setPassword(registerData.password);
      setMode("login");
    } catch (err) {
      setError(err?.message || "Registration failed.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

return (
    // 1. Added p-4 to give the whole screen a nice breathing room buffer on mobile
    <div className="min-h-screen bg-slate-900 flex items-center justify-center font-sans p-4">
      
      
      <div className="bg-white p-6 md:p-10 rounded-3xl shadow-2xl w-full max-w-md">
        <div className="flex rounded-xl bg-slate-100 p-1 mb-6">
          <button
            type="button"
            onClick={() => handleRoleChange("admin")}
            className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${activeRole === "admin" ? "bg-slate-900 text-white" : "text-slate-600 hover:text-slate-900"}`}
          >
            Admin
          </button>
          <button
            type="button"
            onClick={() => handleRoleChange("teacher")}
            className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${activeRole === "teacher" ? "bg-blue-600 text-white" : "text-slate-600 hover:text-slate-900"}`}
          >
            Teacher
          </button>
          <button
            type="button"
            onClick={() => handleRoleChange("student")}
            className={`flex-1 py-2 rounded-lg text-sm font-bold transition-all ${activeRole === "student" ? "bg-green-600 text-white" : "text-slate-600 hover:text-slate-900"}`}
          >
            Student
          </button>
        </div>
        
        <div className="text-center mb-6 md:mb-8">
          {/* 3. Shrunk the title slightly on mobile (text-2xl) but kept it big on desktop (md:text-3xl) */}
          <h1 className="text-2xl md:text-3xl font-extrabold text-slate-800 tracking-tight">Vidyavahini Portal</h1>
          <p className="text-xs md:text-sm text-slate-500 mt-2 font-bold uppercase tracking-wider">Smart Timetable & Tracking</p>
          <p className="text-xs md:text-sm text-slate-600 mt-2 font-semibold">{roleLabel[activeRole]} Portal</p>
        </div>

        {error && (
          <div className="bg-red-50 text-red-600 p-3 rounded-lg text-center font-bold mb-6 border border-red-100">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-green-50 text-green-700 p-3 rounded-lg text-center font-bold mb-6 border border-green-100">
            {success}
          </div>
        )}

        {activeRole !== "admin" && (
          <div className="flex rounded-lg bg-slate-100 p-1 mb-6">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={`flex-1 py-2 rounded-md text-sm font-bold transition-all ${mode === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={`flex-1 py-2 rounded-md text-sm font-bold transition-all ${mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}
            >
              Create Account
            </button>
          </div>
        )}

        {mode === "login" && (
          <form onSubmit={handleLogin} className="space-y-6">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-bold"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl shadow-lg shadow-blue-200 transition-all active:scale-95 disabled:opacity-70"
            >
              {loading ? "Verifying Securely..." : "Secure Login"}
            </button>
          </form>
        )}

        {mode === "register" && activeRole !== "admin" && (
          <form onSubmit={handleRegister} className="space-y-5">
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Full Name</label>
              <input
                type="text"
                name="name"
                value={registerData.name}
                onChange={handleRegisterChange}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Email Address</label>
              <input
                type="email"
                name="email"
                value={registerData.email}
                onChange={handleRegisterChange}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Password</label>
              <input
                type="password"
                name="password"
                value={registerData.password}
                onChange={handleRegisterChange}
                className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-bold"
                required
              />
            </div>

            {activeRole === "teacher" && (
              <>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Timetable Initials</label>
                  <input
                    type="text"
                    name="initials"
                    value={registerData.initials}
                    onChange={handleRegisterChange}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Teaching Semester</label>
                  <select
                    name="teachingSemester"
                    value={registerData.teachingSemester}
                    onChange={handleRegisterChange}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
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
                    value={registerData.subjects}
                    onChange={handleRegisterChange}
                    placeholder="e.g. DBMS, OOP, Python"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                  />
                </div>
              </>
            )}

            {activeRole === "student" && (
              <>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">USN</label>
                  <input
                    type="text"
                    name="usn"
                    value={registerData.usn}
                    onChange={handleRegisterChange}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">Semester</label>
                  <select
                    name="semester"
                    value={registerData.semester}
                    onChange={handleRegisterChange}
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
                    value={registerData.section}
                    onChange={handleRegisterChange}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all font-medium"
                    required
                  />
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-slate-900 hover:bg-slate-950 text-white font-bold py-3.5 rounded-xl shadow-lg transition-all active:scale-95 disabled:opacity-70"
            >
              {loading ? "Creating Account..." : "Create Account"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default Login;