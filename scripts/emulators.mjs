// Запуск эмуляторов auth + firestore + functions для локальной разработки (npm run emulators).
//
// На некоторых сборках Windows Java не может открыть unix-socket во временной папке
// профиля («Unable to establish loopback connection»), и эмулятор Firestore падает.
// Даём Java короткую папку внутри проекта.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const socketDir = fileURLToPath(new URL('../.emulator-tmp', import.meta.url))
mkdirSync(socketDir, { recursive: true })

const env = {
  ...process.env,
  JAVA_TOOL_OPTIONS: `${process.env.JAVA_TOOL_OPTIONS ?? ''} -Djdk.net.unixdomain.tmpdir=${socketDir}`.trim(),
}

const child = spawn(
  'npx firebase emulators:start --only auth,firestore,functions --project demo-edu-core',
  { stdio: 'inherit', env, shell: true },
)
child.on('exit', (code) => process.exit(code ?? 0))
