// Connexion Google (Firebase) et appels au serveur, pour les trois pages.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, OAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';

export const $ = (i) => document.getElementById(i);
export const fcfa = (n) => Number(n).toLocaleString('fr-FR') + ' FCFA';
let auth;
export async function demarrer(change) {
  const r = await fetch('/api/boutique'), b = await r.json();
  if (!r.ok) throw new Error(b.erreur);
  auth = getAuth(initializeApp(b.firebase));
  onAuthStateChanged(auth, change);
  return b;
}
export const jeton = () => auth.currentUser.getIdToken();
export const entrer = () => signInWithPopup(auth, new GoogleAuthProvider());
export const entrerApple = () => { const a = new OAuthProvider('apple.com'); a.addScope('email'); return signInWithPopup(auth, a); };
export const sortir = () => signOut(auth);
export async function appel(chemin, corps, methode) {
  const r = await fetch(chemin, { method: methode || (corps ? 'POST' : 'GET'), headers: { Authorization: 'Bearer ' + await jeton(), ...(corps ? { 'Content-Type': 'application/json' } : {}) }, body: corps && JSON.stringify(corps) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.erreur || 'Le service ne répond pas.'); e.code = r.status; throw e; }
  return j;
}
