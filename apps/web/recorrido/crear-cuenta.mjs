/**
 * Crea un tutor ficticio y escribe sus datos en la salida, para la prueba. No se ejecuta aquí: la prueba lo
 * envía a `node` dentro del contenedor de la API, así que `./dist` es la de `braille-backend` y el guion no
 * queda en ninguna imagen. `guardarCuenta` no comprueba el entorno; por eso se revisa la base antes de usarla.
 */
import { randomUUID } from 'node:crypto';
import { cargarConfiguracion } from './dist/config/configuracion.js';
import { AUTORIZACION_DATOS } from './dist/identidad/autorizacion-datos.js';
import { crearHuella } from './dist/identidad/credenciales.js';
import { guardarCuenta } from './dist/identidad/guardar-cuenta.js';
import { PrismaService } from './dist/prisma/prisma.service.js';

const configuracion = cargarConfiguracion();
const { hostname, pathname } = new URL(configuracion.urlBaseDeDatos);
if (hostname !== 'db' || pathname !== '/braille_recorrido') {
  throw new Error('Esta no es la base del recorrido. No se creó ninguna cuenta.');
}

const cuenta = {
  nombre: 'Tutor ficticio',
  correo: `${randomUUID()}@ejemplo.test`,
  contrasena: `A-${randomUUID()}`,
};
const db = new PrismaService(configuracion);
try {
  const { id: rolId } = await db.rol.findUniqueOrThrow({ where: { nombre: 'tutor' } });
  const contrasenaHash = await crearHuella(cuenta.contrasena);
  await guardarCuenta(
    db,
    {
      nombre: cuenta.nombre,
      correo: cuenta.correo,
      contrasenaHash,
      rolId,
      versionAutorizacion: AUTORIZACION_DATOS.version,
    },
    new Date(),
  );
} finally {
  await db.$disconnect();
}
console.log(JSON.stringify(cuenta));
