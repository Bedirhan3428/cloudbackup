import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";
import { getStorage } from "firebase/storage";

// Sigal Media Social Firebase Yapılandırması
const firebaseConfig = {
  apiKey: "AIzaSyDYa8M6NKYyAdxLFrSusxrPAqb-YR3lYug",
  authDomain: "sigalmedia-social.firebaseapp.com",
  databaseURL: "https://sigalmedia-social-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "sigalmedia-social",
  storageBucket: "sigalmedia-social.firebasestorage.app",
  messagingSenderId: "14164474469",
  appId: "1:14164474469:web:a21cebfc1faf31c8c6e48c",
  measurementId: "G-1F8P6V572X"
};

// Firebase'i Başlat
const app = initializeApp(firebaseConfig);

// Servisleri Dışa Aktar
export const db = getFirestore(app);
export const storage = getStorage(app);

// SDK Çakışmalarını Önlemek İçin Tüm Firestore ve Storage Fonksiyonlarını Buradan Aktarıyoruz
export * from "firebase/firestore";
export * from "firebase/storage";
