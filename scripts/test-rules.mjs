import { spawn } from 'node:child_process'

// firebase emulators:exec necesita una única cadena con el comando a ejecutar;
// usar spawn con un array evita problemas de comillas entre cmd.exe y bash.
const firebase = process.platform === 'win32' ? 'npx.cmd' : 'npx'

// En Windows `spawn(..., { shell: true })` necesita las comillas para que la
// CLI reciba un único argumento; en Linux/macOS las comillas serían literales
// y `emulators:exec` intentaría ejecutar un binario llamado `"node`.
const testCommand = process.platform === 'win32'
  ? '"node scripts/run-tests.mjs"'
  : 'node scripts/run-tests.mjs'

const args = [
  '--no-install',
  'firebase',
  'emulators:exec',
  '--only', 'firestore',
  '--project', 'demo-securitysystem',
  testCommand
]

const child = spawn(firebase, args, {
  cwd: process.cwd(),
  stdio: 'inherit',
  shell: process.platform === 'win32'
})

child.on('error', (error) => {
  console.error('No se pudo iniciar el emulador de Firestore:', error.message)
  process.exit(1)
})

child.on('exit', (code) => process.exit(code ?? 1))
