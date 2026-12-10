import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

const app = initializeApp(firebaseConfig)

// Secondary app for creating users without signing out the current admin
const secondaryApp = initializeApp(firebaseConfig, 'secondary')

export const auth = getAuth(app)
export const secondaryAuth = getAuth(secondaryApp)
export const db = getFirestore(app)
export const functions = getFunctions(app)

// Локальные эмуляторы: `npm run dev:emulator` (режим emulator, см. .env.emulator)
// Порты по умолчанию — из firebase.json; VITE_EMULATOR_*_PORT — если они заняты другим эмулятором.
if (import.meta.env.VITE_USE_EMULATORS === 'true') {
  const env = import.meta.env
  const authUrl = `http://127.0.0.1:${env.VITE_EMULATOR_AUTH_PORT || 9099}`
  connectAuthEmulator(auth, authUrl, { disableWarnings: true })
  connectAuthEmulator(secondaryAuth, authUrl, { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', Number(env.VITE_EMULATOR_FIRESTORE_PORT || 8080))
  connectFunctionsEmulator(functions, '127.0.0.1', Number(env.VITE_EMULATOR_FUNCTIONS_PORT || 5001))
}
