import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

export const firebaseConfig = {
  projectId: 'splitly-d658b',
  appId: '1:622773156878:web:4f01752446c1420a82d05f',
  storageBucket: 'splitly-d658b.firebasestorage.app',
  apiKey: 'AIzaSyBDzUurQhbwpUf0JGLilopzMHEskM_HSQI',
  authDomain: 'splitly-d658b.firebaseapp.com',
  messagingSenderId: '622773156878',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});
