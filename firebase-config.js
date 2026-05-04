import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";
import { getAnalytics } from "firebase/analytics";

// Configuración de Firebase obtenida de tu consola
const firebaseConfig = {
  apiKey: "AIzaSyAV-g9EXcAgVitnv9AqtWWhIEv8Zf5M-o4",
  authDomain: "scp-store-bb568.firebaseapp.com",
  projectId: "scp-store-bb568",
  storageBucket: "scp-store-bb568.firebasestorage.app",
  messagingSenderId: "84875202995",
  appId: "1:84875202995:web:88c572caaacab1aa153bc6",
  measurementId: "G-VQG3H0Z9TJ"
};

// Inicializar Firebase
const app = initializeApp(firebaseConfig);
export const analytics = getAnalytics(app);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
