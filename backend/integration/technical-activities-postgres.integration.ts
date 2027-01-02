import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import {
  CumplimientoItem,
  EstadoActividadTecnica,
  EstadoInspeccion,
  PrismaClient,
  Rol,
  RolOrganizacion,
  TipoEvidenciaActividad,
  TipoActividadTecnica,
  TipoChecklist,
  TipoOrganizacion,
} from "@prisma/client";
import { ActividadesTecnicasService } from "../src/actividades-tecnicas/actividades-tecnicas.service";
import { TenancyService } from "../src/tenancy/tenancy.service";
import { UsuariosService } from "../src/usuarios/usuarios.service";

const prisma = new PrismaClient();
const tenancy = new TenancyService(prisma as never);
const service = new ActividadesTecnicasService(prisma as never, tenancy);
const users = new UsuariosService(prisma as never);

async function main() {
  const ids = {
    empresa: randomUUID(),
    empresaLegacy: randomUUID(),
    establecimiento: randomUUID(),
    establecimientoSecundario: randomUUID(),
    orgA: randomUUID(),
    orgB: randomUUID(),
    relationA: randomUUID(),
    relationB: randomUUID(),
    techA: randomUUID(),
    techB: randomUUID(),
    supervisor: randomUUID(),
    supervisorMember: randomUUID(),
    supervisorAccess: randomUUID(),
    memberA: randomUUID(),
    memberB: randomUUID(),
    accessA: randomUUID(),
    accessB: randomUUID(),
    checklist: randomUUID(),
    checklistItem: randomUUID(),
    inspection: randomUUID(),
  };
  const password = "hash";
  const contextA = {
    organizacionId: ids.orgA,
    empresaId: ids.empresa,
    organizacionEmpresaId: ids.relationA,
    accesoEmpresaId: ids.accessA,
    usuarioId: ids.techA,
    rol: Rol.TECNICO,
  } as const;
  const contextB = {
    organizacionId: ids.orgB,
    empresaId: ids.empresa,
    organizacionEmpresaId: ids.relationB,
    accesoEmpresaId: ids.accessB,
    usuarioId: ids.techB,
    rol: Rol.TECNICO,
  } as const;

  try {
    await prisma.empresa.create({
      data: { id: ids.empresa, nombre: "Actividad compartida fixture" },
    });
    await prisma.empresa.create({
      data: { id: ids.empresaLegacy, nombre: "Empresa legacy del técnico" },
    });
    await prisma.establecimiento.create({
      data: {
        id: ids.establecimiento,
        empresaId: ids.empresa,
        nombre: "Planta compartida",
      },
    });
    await prisma.establecimiento.create({
      data: {
        id: ids.establecimientoSecundario,
        empresaId: ids.empresa,
        nombre: "Planta secundaria",
      },
    });
    await prisma.organizacion.createMany({
      data: [
        {
          id: ids.orgA,
          nombre: "Consultora A actividades",
          tipo: TipoOrganizacion.CONSULTORA,
        },
        {
          id: ids.orgB,
          nombre: "Consultora B actividades",
          tipo: TipoOrganizacion.CONSULTORA,
        },
      ],
    });
    await prisma.organizacionEmpresa.createMany({
      data: [
        { id: ids.relationA, organizacionId: ids.orgA, empresaId: ids.empresa },
        { id: ids.relationB, organizacionId: ids.orgB, empresaId: ids.empresa },
      ],
    });
    await prisma.usuario.createMany({
      data: [
        {
          id: ids.techA,
          email: `technical-a-${ids.techA}@seh.test`,
          password,
          nombre: "Técnico",
          apellido: "A",
          rol: Rol.TECNICO,
          // La autorización vigente se concede sobre la empresa compartida;
          // este campo representa sólo la pertenencia legacy del usuario.
          empresaId: ids.empresaLegacy,
        },
        {
          id: ids.techB,
          email: `technical-b-${ids.techB}@seh.test`,
          password,
          nombre: "Técnico",
          apellido: "B",
          rol: Rol.TECNICO,
          empresaId: ids.empresa,
        },
      ],
    });
    await prisma.organizacionMiembro.createMany({
      data: [
        {
          id: ids.memberA,
          organizacionId: ids.orgA,
          usuarioId: ids.techA,
          rol: RolOrganizacion.AUDITOR_ORGANIZACION,
        },
        {
          id: ids.memberB,
          organizacionId: ids.orgB,
          usuarioId: ids.techB,
          rol: RolOrganizacion.AUDITOR_ORGANIZACION,
        },
      ],
    });
    await prisma.accesoEmpresa.createMany({
      data: [
        {
          id: ids.accessA,
          organizacionEmpresaId: ids.relationA,
          organizacionMiembroId: ids.memberA,
          organizacionId: ids.orgA,
          empresaId: ids.empresa,
          rol: Rol.TECNICO,
        },
        {
          id: ids.accessB,
          organizacionEmpresaId: ids.relationB,
          organizacionMiembroId: ids.memberB,
          organizacionId: ids.orgB,
          empresaId: ids.empresa,
          rol: Rol.TECNICO,
        },
      ],
    });
    await prisma.accesoEstablecimiento.createMany({
      data: [
        {
          accesoEmpresaId: ids.accessA,
          establecimientoId: ids.establecimiento,
          empresaId: ids.empresa,
        },
        {
          accesoEmpresaId: ids.accessA,
          establecimientoId: ids.establecimientoSecundario,
          empresaId: ids.empresa,
        },
        {
          accesoEmpresaId: ids.accessB,
          establecimientoId: ids.establecimiento,
          empresaId: ids.empresa,
        },
      ],
    });

    await prisma.checklist.create({
      data: {
        id: ids.checklist,
        nombre: "Checklist histórico de actividad",
        tipo: TipoChecklist.GENERAL,
        organizacionId: ids.orgA,
        items: {
          create: {
            id: ids.checklistItem,
            descripcion: "Condición histórica",
            orden: 1,
            obligatorio: true,
          },
        },
      },
    });
    await prisma.inspeccion.create({
      data: {
        id: ids.inspection,
        sector: "Producción",
        estado: EstadoInspeccion.COMPLETADA,
        fechaHoraInicio: new Date("2026-11-28T23:30:00.000Z"),
        fechaHoraFin: new Date("2026-11-28T23:45:00.000Z"),
        empresaId: ids.empresa,
        organizacionEmpresaId: ids.relationA,
        establecimientoId: ids.establecimiento,
        checklistId: ids.checklist,
        creadoPorId: ids.techA,
        asignadoAId: ids.techA,
        usuarioId: ids.techA,
        items: {
          create: {
            checklistItemId: ids.checklistItem,
            cumplimiento: CumplimientoItem.CUMPLE,
          },
        },
      },
    });
    const historicBefore = await prisma.inspeccion.findUniqueOrThrow({
      where: { id: ids.inspection },
      select: { fechaHoraInicio: true, fechaHoraFin: true, estado: true },
    });

    const first = await service.create(
      {
        tipo: TipoActividadTecnica.RELEVAMIENTO,
        establecimientoId: ids.establecimiento,
        inspeccionId: ids.inspection,
        descripcion: "Relevamiento asociado sin duplicar horas de inspección",
        idempotencyKey: "technical-visit-001",
      },
      contextA,
    );
    assert.equal(first.estado, EstadoActividadTecnica.PROGRAMADA);
    const repeated = await service.create(
      {
        tipo: TipoActividadTecnica.RELEVAMIENTO,
        establecimientoId: ids.establecimiento,
        inspeccionId: ids.inspection,
        idempotencyKey: "technical-visit-001",
      },
      contextA,
    );
    assert.equal(
      repeated.id,
      first.id,
      "la misma clave no debe crear otra actividad",
    );
    const [raceOne, raceTwo] = await Promise.all([
      service.create(
        {
          tipo: TipoActividadTecnica.REUNION,
          establecimientoId: ids.establecimiento,
          idempotencyKey: "technical-visit-race-001",
        },
        contextA,
      ),
      service.create(
        {
          tipo: TipoActividadTecnica.REUNION,
          establecimientoId: ids.establecimiento,
          idempotencyKey: "technical-visit-race-001",
        },
        contextA,
      ),
    ]);
    assert.equal(
      raceOne.id,
      raceTwo.id,
      "la carrera idempotente no debe duplicar actividades",
    );
    assert.equal(
      await prisma.actividadTecnica.count({
        where: {
          organizacionId: ids.orgA,
          idempotencyKey: "technical-visit-race-001",
        },
      }),
      1,
    );

    await assert.rejects(
      service.start(first.id, undefined, contextA),
      (error: unknown) =>
        error instanceof Error && error.message.includes("GPS"),
      "la falta de GPS debe exigir una excepción documentada",
    );
    const started = await service.start(
      first.id,
      { excepcion: "GPS no disponible dentro de la nave" },
      contextA,
    );
    assert.equal(started.estado, EstadoActividadTecnica.EN_CURSO);
    assert.equal(started.ubicaciones[0].estadoVerificacion, "NO_DISPONIBLE");

    // Se simula que el inicio ocurrió el día anterior para verificar que el
    // cierre no depende de que ambas marcas estén en la misma fecha.
    await prisma.actividadTecnica.update({
      where: { id: first.id },
      data: { inicio: new Date(Date.now() - 26 * 60 * 60 * 1000) },
    });
    const finished = await service.finish(first.id, undefined, contextA);
    assert.equal(finished.estado, EstadoActividadTecnica.FINALIZADA);
    assert.ok(
      finished.inicio && finished.fin && finished.fin > finished.inicio,
    );
    const historicAfter = await prisma.inspeccion.findUniqueOrThrow({
      where: { id: ids.inspection },
      select: { fechaHoraInicio: true, fechaHoraFin: true, estado: true },
    });
    assert.deepEqual(
      historicAfter,
      historicBefore,
      "la actividad no debe alterar horas ni estado históricos",
    );

    const secondary = await service.create(
      {
        tipo: TipoActividadTecnica.RELEVAMIENTO,
        establecimientoId: ids.establecimientoSecundario,
        idempotencyKey: "technical-visit-secondary-001",
      },
      contextA,
    );
    const primaryOnly = await service.list(
      { establecimientoId: ids.establecimiento },
      contextA,
    );
    assert.ok(primaryOnly.length > 0);
    assert.ok(
      primaryOnly.every(
        (item) => item.establecimientoId === ids.establecimiento,
      ),
    );
    assert.equal(
      (await service.list({ establecimientoId: randomUUID() }, contextA))
        .length,
      0,
      "un filtro fuera del ámbito no debe ampliarse al ámbito completo",
    );
    assert.equal(secondary.establecimientoId, ids.establecimientoSecundario);

    const scheduledWithoutStart = await service.create(
      {
        tipo: TipoActividadTecnica.RELEVAMIENTO,
        establecimientoId: ids.establecimiento,
        fechaProgramada: "2026-12-20T13:00:00.000Z",
        idempotencyKey: "technical-visit-scheduled-without-start",
      },
      contextA,
    );
    assert.equal(scheduledWithoutStart.estado, EstadoActividadTecnica.PROGRAMADA);
    assert.equal(scheduledWithoutStart.inicio, null);
    assert.equal(scheduledWithoutStart.fin, null);
    const scheduledInRange = await service.list(
      {
        fechaDesde: new Date("2026-12-20T03:00:00.000Z"),
        fechaHasta: new Date("2026-12-21T02:59:59.999Z"),
      },
      contextA,
    );
    assert.ok(
      scheduledInRange.some((item) => item.id === scheduledWithoutStart.id),
      "una visita programada debe aparecer aunque aún no tenga inicio",
    );

    await assert.rejects(
      service.create(
        {
          tipo: TipoActividadTecnica.CAPACITACION,
          establecimientoId: ids.establecimiento,
        },
        { ...contextA, usuarioId: ids.techB },
      ),
      (error: unknown) => error instanceof ForbiddenException,
      "un técnico de la consultora B no puede registrar en el contexto A",
    );
    await assert.rejects(
      service.findOne(first.id, contextB),
      (error: unknown) => error instanceof NotFoundException,
      "la consultora B no puede consultar actividades de A aunque comparta la empresa",
    );

    const simultaneousA = await service.create(
      {
        tipo: TipoActividadTecnica.SIMULACRO,
        establecimientoId: ids.establecimiento,
        idempotencyKey: "technical-visit-002",
      },
      contextA,
    );
    await service.start(
      simultaneousA.id,
      { latitud: -34.6037, longitud: -58.3816, precisionMetros: 7 },
      contextA,
    );
    const overlapSameTechnician = await service.create(
      {
        tipo: TipoActividadTecnica.REUNION,
        establecimientoId: ids.establecimiento,
        idempotencyKey: "technical-visit-003",
      },
      contextA,
    );
    await assert.rejects(
      service.start(
        overlapSameTechnician.id,
        {
          excepcion:
            "Actividad simultánea rechazada por control de solapamiento",
        },
        contextA,
      ),
      (error: unknown) => error instanceof ConflictException,
      "un técnico no puede iniciar dos actividades presenciales superpuestas",
    );

    const simultaneousB = await service.create(
      {
        tipo: TipoActividadTecnica.CAPACITACION,
        establecimientoId: ids.establecimiento,
        idempotencyKey: "technical-visit-b-001",
      },
      contextB,
    );
    const simultaneousBStarted = await service.start(
      simultaneousB.id,
      { excepcion: "GPS no disponible dentro del aula" },
      contextB,
    );
    assert.equal(simultaneousBStarted.estado, EstadoActividadTecnica.EN_CURSO);
    await service.finish(
      simultaneousA.id,
      { latitud: -34.6037, longitud: -58.3816, precisionMetros: 9 },
      contextA,
    );
    await service.finish(simultaneousB.id, undefined, contextB);

    const transitionRace = await service.create(
      {
        tipo: TipoActividadTecnica.SEGUIMIENTO,
        establecimientoId: ids.establecimiento,
        idempotencyKey: "technical-visit-transition-race",
      },
      contextA,
    );
    await service.start(
      transitionRace.id,
      { excepcion: "GPS no disponible durante la transición" },
      contextA,
    );
    const transitionResults = await Promise.allSettled([
      service.finish(transitionRace.id, undefined, contextA),
      service.cancel(transitionRace.id, contextA),
    ]);
    assert.equal(
      transitionResults.filter((result) => result.status === "fulfilled")
        .length,
      1,
      "sólo una transición terminal debe ganar la carrera",
    );
    const transitionState = await prisma.actividadTecnica.findUniqueOrThrow({
      where: { id: transitionRace.id },
      select: { estado: true, inicio: true, fin: true },
    });
    if (transitionState.estado === EstadoActividadTecnica.FINALIZADA) {
      assert.ok(transitionState.inicio && transitionState.fin);
    } else {
      assert.equal(transitionState.estado, EstadoActividadTecnica.CANCELADA);
      assert.equal(transitionState.fin, null);
    }
    await assert.rejects(
      service.cancel(transitionRace.id, contextA),
      (error: unknown) => error instanceof ConflictException,
      "una actividad finalizada no puede cancelarse después",
    );

    await assert.rejects(
      service.addEvidence(
        first.id,
        {
          tipo: TipoEvidenciaActividad.FOTO,
          referencia: "https://external.invalid/photo.jpg",
        },
        contextA,
      ),
      /referencia interna/,
      "las evidencias no deben aceptar URLs arbitrarias",
    );
    await service.addEvidence(
      first.id,
      {
        tipo: TipoEvidenciaActividad.FOTO,
        referencia: `/api/actividades-tecnicas/${first.id}/evidencias/photo.webp`,
      },
      contextA,
    );
    // Real Prisma regression: contextual roles and scopes determine operational
    // assignment even when the user's legacy company/role are different.
    await prisma.usuario.create({ data: {
      id: ids.supervisor, email: `supervisor-${ids.supervisor}@seh.test`,
      password, nombre: "Supervisora", apellido: "A",
      rol: Rol.TECNICO, empresaId: ids.empresaLegacy,
    } });
    await prisma.organizacionMiembro.create({ data: {
      id: ids.supervisorMember, organizacionId: ids.orgA, usuarioId: ids.supervisor,
      rol: RolOrganizacion.AUDITOR_ORGANIZACION,
    } });
    await prisma.accesoEmpresa.create({ data: {
      id: ids.supervisorAccess, organizacionEmpresaId: ids.relationA,
      organizacionMiembroId: ids.supervisorMember, organizacionId: ids.orgA,
      empresaId: ids.empresa, rol: Rol.SUPERVISOR,
    } });
    const responsibleA = await users.findOperationalResponsibles(ids.empresa, ids.relationA, ids.establecimiento);
    assert.deepEqual(new Set(responsibleA.map((user) => user.id)), new Set([ids.techA, ids.supervisor]));
    assert.equal(responsibleA.find((user) => user.id === ids.supervisor)?.rol, Rol.SUPERVISOR);
    assert.equal(responsibleA.find((user) => user.id === ids.supervisor)?.empresaId, ids.empresa);
    assert.deepEqual(await users.findOperationalResponsibles(ids.empresa, ids.relationB, ids.establecimientoSecundario), []);
    assert.deepEqual(await users.findOperationalResponsibles(ids.empresa, ids.relationA, randomUUID()), []);
    assert.ok(!(await users.findAuthorizedTechnicians(ids.empresa, ids.relationA)).some((user) => user.id === ids.supervisor));

    await prisma.accesoEmpresa.update({ where: { id: ids.accessA }, data: { rol: Rol.ADMIN_EMPRESA } });
    const adminContext = { ...contextA, rol: Rol.ADMIN_EMPRESA } as const;
    const supervisorContext = {
      ...contextA, usuarioId: ids.supervisor, accesoEmpresaId: ids.supervisorAccess, rol: Rol.SUPERVISOR,
    } as const;
    await assert.rejects(service.create({
      tipo: TipoActividadTecnica.REUNION, establecimientoId: ids.establecimiento,
      tecnicoId: ids.techB,
    }, adminContext), (error: unknown) => error instanceof ForbiddenException);
    const allocated = await service.create({
      tipo: TipoActividadTecnica.CAPACITACION, establecimientoId: ids.establecimiento,
      tecnicoId: ids.supervisor,
    }, adminContext);
    assert.equal(allocated.tecnicoId, ids.supervisor);
    const self = await service.create({
      tipo: TipoActividadTecnica.REUNION, establecimientoId: ids.establecimientoSecundario,
    }, supervisorContext);
    assert.equal(self.tecnicoId, ids.supervisor);

    await prisma.establecimiento.update({ where: { id: ids.establecimiento }, data: {
      latitud: -34.6037, longitud: -58.3816, radioMetros: 50,
    } });
    const gpsStarted = await service.start(allocated.id, {
      latitud: -34.6037, longitud: -58.3816, precisionMetros: 5,
    }, supervisorContext);
    assert.equal(gpsStarted.ubicaciones.find((location) => location.momento === "INICIO")?.estadoVerificacion, "VERIFICADA");
    const gpsFinished = await service.finish(allocated.id, {
      latitud: -34.6037, longitud: -58.3816, precisionMetros: 100,
    }, supervisorContext);
    assert.equal(gpsFinished.estado, EstadoActividadTecnica.FINALIZADA);
    assert.equal(gpsFinished.ubicaciones.find((location) => location.momento === "FIN")?.estadoVerificacion, "PENDIENTE");
    assert.ok(gpsFinished.ubicaciones.every((location) => location.registradoEn instanceof Date));
    console.log("Operational assignment and GPS lifecycle regression passed");
    console.log(
      "Technical activities PostgreSQL integration passed: isolation, authorization, idempotency, server timestamps, midnight, overlap, GPS exception, evidence and inspection preservation",
    );
  } finally {
    await prisma.actividadTecnicaEvidencia.deleteMany({
      where: { actividad: { organizacionId: { in: [ids.orgA, ids.orgB] } } },
    });
    await prisma.actividadTecnicaUbicacion.deleteMany({
      where: { actividad: { organizacionId: { in: [ids.orgA, ids.orgB] } } },
    });
    await prisma.actividadTecnica.deleteMany({
      where: { organizacionId: { in: [ids.orgA, ids.orgB] } },
    });
    await prisma.inspeccionItem.deleteMany({
      where: { inspeccionId: ids.inspection },
    });
    await prisma.inspeccion.deleteMany({ where: { id: ids.inspection } });
    await prisma.checklistItem.deleteMany({ where: { id: ids.checklistItem } });
    await prisma.checklist.deleteMany({ where: { id: ids.checklist } });
    await prisma.accesoEstablecimiento.deleteMany({
      where: { accesoEmpresaId: { in: [ids.accessA, ids.accessB] } },
    });
    await prisma.accesoEmpresa.deleteMany({
      where: { id: { in: [ids.accessA, ids.accessB, ids.supervisorAccess] } },
    });
    await prisma.organizacionMiembro.deleteMany({
      where: { id: { in: [ids.memberA, ids.memberB, ids.supervisorMember] } },
    });
    await prisma.usuario.deleteMany({
      where: { id: { in: [ids.techA, ids.techB, ids.supervisor] } },
    });
    await prisma.organizacionEmpresa.deleteMany({
      where: { id: { in: [ids.relationA, ids.relationB] } },
    });
    await prisma.organizacion.deleteMany({
      where: { id: { in: [ids.orgA, ids.orgB] } },
    });
    await prisma.establecimiento.deleteMany({
      where: {
        id: { in: [ids.establecimiento, ids.establecimientoSecundario] },
      },
    });
    await prisma.empresa.deleteMany({ where: { id: ids.empresa } });
    await prisma.empresa.deleteMany({ where: { id: ids.empresaLegacy } });
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });


