import React, { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { auth, db } from '../firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { ref, get } from 'firebase/database';

const ProtectedRoute = ({ children, allowedRole }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(null);
  const [userRole, setUserRole] = useState(null);

  useEffect(() => {
    // This listener watches for Firebase login state changes
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        // User is logged in! Now, let's check their role in the database
        const userRef = ref(db, `users/${user.uid}`);
        const snapshot = await get(userRef);
        if (snapshot.exists()) {
          setUserRole(snapshot.val().role);
          setIsAuthenticated(true);
        } else {
          setIsAuthenticated(false);
        }
      } else {
        // Nobody is logged in
        setIsAuthenticated(false);
      }
    });

    return () => unsubscribe();
  }, []);

  // 1. Show a loading screen while the Bouncer checks their ID
  if (isAuthenticated === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <h2 className="text-2xl font-bold text-blue-400 animate-pulse">Checking Security Clearance...</h2>
      </div>
    );
  }

  // 2. If they are NOT logged in, kick them back to the Login page ("/")
  if (!isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  // 3. If they ARE logged in, but trying to access the WRONG page 
  // (e.g. a Student trying to type /admin) -> Send them to their own dashboard
  if (allowedRole && userRole !== allowedRole) {
    return <Navigate to={`/${userRole}`} replace />;
  }

  // 4. If they pass all checks, open the door and let them see the page!
  return children;
};

export default ProtectedRoute;