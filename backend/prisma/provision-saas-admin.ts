import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { PrismaClient, Rol } from '@prisma/client';

const prisma = new PrismaClient();

function argument(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  if (process.env.SAAS_ADMIN_PROVISIONING !== 'true') {
    throw new Error('El aprovisionamiento requiere SAAS_ADMIN_PROVISIONING=true y sólo debe ejecutarse desde el servidor.');
  }

  const email = (argument('--email') || process.env.SAAS_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SAAS_ADMIN_PASSWORD || '';
  const reactivate = process.argv.includes('--reactivate');
  if (!email || !email.includes('@')) throw new Error('Debe indicar --email o SAAS_ADMIN_EMAIL.');
  if (password.length < 16) throw new Error('SAAS_ADMIN_PASSWORD debe tener al menos 16 caracteres.');

  const passwordHash = await bcrypt.hash(password, 12);
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.usuario.findUnique({
      where: { email },
      include: {
        administradoresSaaS: { select: { id: true, activo: true } },
        _count: { select: { membresiasOrganizacion: true } },
      },
    });

    if (existing) {
      if (existing.empresaId || existing.rol !== Rol.ADMIN_SAAS || existing._count.membresiasOrganizacion > 0) {
        throw new Error('El correo ya pertenece a una identidad operativa; no se convierte en Administrador SaaS.');
      }
      const administrator = existing.administradoresSaaS[0];
      if (administrator?.activo || (!reactivate && administrator)) {
        throw new Error('El Administrador SaaS ya existe. Use --reactivate sólo para reactivar una autorización revocada.');
      }
      const user = await tx.usuario.update({
        where: { id: existing.id },
        data: {
          password: passwordHash,
          rol: Rol.ADMIN_SAAS,
          activo: true,
          tokenVersion: { increment: 1 },
          refreshToken: null,
        },
      });
      if (administrator) {
        await tx.administradorSaaS.update({ where: { id: administrator.id }, data: { activo: true } });
      } else {
        await tx.administradorSaaS.create({ data: { id: randomUUID(), usuarioId: user.id, activo: true } });
      }
      return { id: user.id, email: user.email, reactivated: Boolean(administrator) };
    }

    const user = await tx.usuario.create({
      data: {
        id: randomUUID(),
        email,
        password: passwordHash,
        nombre: 'Administrador',
        apellido: 'SaaS',
        rol: Rol.ADMIN_SAAS,
        empresaId: null,
        activo: true,
        requiereVerificacionEmail: false,
        emailVerificadoEn: new Date(),
      },
    });
    await tx.administradorSaaS.create({ data: { id: randomUUID(), usuarioId: user.id, activo: true } });
    return { id: user.id, email: user.email, reactivated: false };
  });

  console.log(JSON.stringify({ ok: true, ...result }));
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'No se pudo aprovisionar el Administrador SaaS.');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
