// Punto de entrada sin flags para `firebase emulators:exec` (evita que la CLI
// interprete `--test` como opción suya en Windows).
import '../tests/firestore.rules.test.js'
import '../tests/message-crypto.test.js'
