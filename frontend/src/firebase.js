import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getDatabase } from "firebase/database"; // Changed to Realtime Database

const firebaseConfig = {
  apiKey: "AIzaSyAR75CGulhIqyg3o8HWl0qQdvH7PS3QcZg",
  authDomain: "vidyavahini-port.firebaseapp.com",
  projectId: "vidyavahini-port",
  storageBucket: "vidyavahini-port.firebasestorage.app",
  messagingSenderId: "89290666823",
  appId: "1:89290666823:web:db76a313b790646c17d262",
  measurementId: "G-8Z3GHPTV2X"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app); // Changed to getDatabase