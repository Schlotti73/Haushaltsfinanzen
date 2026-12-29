import { appendFileSync, copyFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Lizenztexte, die mit dem Frontend ausgeliefert und unter "Ueber diese
// Anwendung" verlinkt werden. Sie entstehen nur beim Bau, im Dev-Server gibt es
// sie nicht.
//
// fremdlizenzen.txt schreibt Vite selbst (build.license) - aber nur fuer
// JavaScript-Pakete. Tailwind steckt allein im CSS, und die Sprachdaten der
// Texterkennung kommen gar nicht aus npm; beide werden hier angehaengt. Die
// Python-Pakete bringen ihre Texte in den Wheels mit.
//
// lizenz.txt ist eine Kopie der LICENSE im Projektstamm. Fehlt sie, bricht der
// Bau ab: ein Paket ohne Lizenztext soll nicht unbemerkt entstehen.
const FREMDLIZENZEN = 'fremdlizenzen.txt'

function lizenztexte() {
  const anhang = [
    ['tailwindcss (MIT)', 'node_modules/tailwindcss/LICENSE'],
    ['tessdata_fast 4.1.0, Sprachdaten deu und eng (Apache-2.0)', 'lizenzen/tessdata_fast.txt'],
  ]
  return {
    name: 'lizenztexte',
    apply: 'build',
    writeBundle({ dir }) {
      const hier = import.meta.dirname
      for (const [titel, datei] of anhang) {
        const text = readFileSync(resolve(hier, datei), 'utf-8').trim()
        appendFileSync(resolve(dir, FREMDLIZENZEN), `\n## ${titel}\n\n${text}\n`)
      }
      copyFileSync(resolve(hier, '../LICENSE'), resolve(dir, 'lizenz.txt'))
    },
  }
}

export default defineConfig({
  plugins: [react(), lizenztexte()],
  server: {
    proxy: {
      '/api': {
        target: process.env.API_TARGET || 'http://127.0.0.1:8000',
        changeOrigin: true,
      },
    },
  },
  build: {
    outDir: '../backend/static',
    emptyOutDir: true,
    license: { fileName: FREMDLIZENZEN },
  },
})
