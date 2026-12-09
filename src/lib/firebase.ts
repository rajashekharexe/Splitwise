import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

export const firebaseConfig = {
  projectId: 'splitly-invictus-2026',
  appId: '1:1059516910076:web:eef58b815d4d619532ca79',
  storageBucket: 'splitly-invictus-2026.firebasestorage.app',
  apiKey: 'AIzaSyCMHeKDIkHo0-0mG2R5Ws-Qd9b5nNjffwA',
  authDomain: 'splitly-invictus-2026.firebaseapp.com',
  messagingSenderId: '1059516910076',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});
