import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  Optional,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUsuarioDto, UpdateUsuarioDto, ChangePasswordDto, AdminChangePasswordDto } from './dto';
import { EstadoRelacionEmpresa, Prisma, Rol } from '@prisma/client';
import { RolOrganizacion } from '@prisma/client';
import { randomUUID } from 'crypto';
import { SaasCommercialService } from '../saas/saas-commercial.service';

@Injectable()
export class UsuariosService {
  constructor(private prisma: PrismaService, @Optional() private readonly commercial?: SaasCommercialService) {}

  private commercialService() {
    if (!this.commercial) {
      throw new InternalServerErrorException('La validación comercial no está configurada');
    }
    return this.commercial;
  }

  private withContextualRole(user: any) {
    const contextualAccess = user.membresiasOrganizacion
      ?.flatMap((membership: any) => membership.accesosEmpresa || [])
      .find((access: any) => access.rol);
    const { membresiasOrganizacion: _scopedMemberships, ...result } = user;
    return {
      ...result,
      rol: contextualAccess?.rol || user.rol,
      ...(contextualAccess?.activo !== undefined ? { activo: contextualAccess.activo } : {}),
    };
  }

  private async findScopedAccess(
    id: string,
    empresaId: string | undefined,
    organizacionId: string | undefined,
    organizacionEmpresaId: string | undefined,
  ) {
    if (!empresaId || !organizacionId || !organizacionEmpresaId) {
      throw new ForbiddenException('La administración de usuarios requiere un contexto de empresa activo');
    }

    const access = await this.prisma.accesoEmpresa.findFirst({
      where: {
        empresaId,
        organizacionId,
        organizacionEmpresaId,
        organizacionMiembro: { usuarioId: id, activa: true },
        organizacionEmpresa: { estado: EstadoRelacionEmpresa.ACTIVA },
      },
      select: { id: true, rol: true, activo: true, organizacionMiembroId: true },
    });
    if (!access) throw new NotFoundException('Acceso del usuario no encontrado');
    return access;
  }

  private async readIdentity(id: string) {
    return this.prisma.usuario.findUniqueOrThrow({
      where: { id },
      select: {
        id: true,
        email: true,
        nombre: true,
        apellido: true,
        rol: true,
        activo: true,
        updatedAt: true,
        empresaId: true,
      },
    });
  }

  /**
   * Obtener todos los usuarios de una empresa
   */
  async findAll(empresaId: string, filters?: { rol?: Rol; activo?: boolean }, organizacionId?: string, organizacionEmpresaId?: string) {
    const scopedMembership = organizacionId && organizacionEmpresaId
      ? {
          membresiasOrganizacion: {
            some: {
              organizacionId,
              activa: true,
              accesosEmpresa: {
                some: {
                  organizacionEmpresaId,
                  empresaId,
                  ...(filters?.activo !== undefined ? { activo: filters.activo } : {}),
                  organizacionEmpresa: { estado: EstadoRelacionEmpresa.ACTIVA },
                  ...(filters?.rol && { rol: filters.rol }),
                },
              },
            },
          },
        }
      : organizacionId
        ? { membresiasOrganizacion: { some: { organizacionId, activa: true } } }
        : {};
    const users = await this.prisma.usuario.findMany({
      where: {
        empresaId,
        ...scopedMembership,
        ...(!organizacionEmpresaId && filters?.rol && { rol: filters.rol }),
        ...(!organizacionEmpresaId && filters?.activo !== undefined && { activo: filters.activo }),
      },
      select: {
        id: true,
        email: true,
        nombre: true,
        apellido: true,
        rol: true,
        activo: true,
        ultimoAcceso: true,
        createdAt: true,
        empresaId: true,
        ...(organizacionId && organizacionEmpresaId && {
          membresiasOrganizacion: {
            where: { organizacionId, activa: true },
            select: {
              accesosEmpresa: {
                where: { organizacionEmpresaId, empresaId },
                select: { rol: true, activo: true },
              },
            },
          },
        }),
      },
      orderBy: { nombre: 'asc' },
    });
    return users.map((user: any) => this.withContextualRole(user));
  }

  async findAuthorizedTechnicians(empresaId: string, organizacionEmpresaId: string) {
    const users = await this.prisma.usuario.findMany({
      where: {
        empresaId,
        activo: true,
        membresiasOrganizacion: {
          some: {
            activa: true,
            accesosEmpresa: {
              some: {
                empresaId,
                organizacionEmpresaId,
                activo: true,
                organizacionEmpresa: { estado: EstadoRelacionEmpresa.ACTIVA },
                rol: Rol.TECNICO,
              },
            },
          },
        },
      },
      select: {
        id: true,
        email: true,
        nombre: true,
        apellido: true,
        rol: true,
        activo: true,
        ultimoAcceso: true,
        createdAt: true,
        empresaId: true,
        membresiasOrganizacion: {
          where: { activa: true },
          select: {
            accesosEmpresa: {
              where: { organizacionEmpresaId, empresaId, activo: true },
              select: { rol: true, activo: true },
            },
          },
        },
      },
      orderBy: { nombre: 'asc' },
    });
    return users.map((user: any) => this.withContextualRole(user));
  }

  async findResolutionResponsibles(
    empresaId: string,
    organizacionEmpresaId: string,
    establecimientoId?: string,
  ) {
    const users = await this.prisma.usuario.findMany({
      where: {
        empresaId,
        activo: true,
        membresiasOrganizacion: {
          some: {
            activa: true,
            accesosEmpresa: {
              some: {
                empresaId,
                organizacionEmpresaId,
                activo: true,
                organizacionEmpresa: { estado: EstadoRelacionEmpresa.ACTIVA },
                rol: { in: [Rol.ADMIN_EMPRESA, Rol.SUPERVISOR, Rol.TECNICO] },
                ...(establecimientoId && {
                  OR: [
                    { rol: { in: [Rol.ADMIN_EMPRESA, Rol.SUPERVISOR] } },
                    {
                      rol: Rol.TECNICO,
                      establecimientos: {
                        some: {
                          establecimientoId,
                          establecimiento: { empresaId, activo: true },
                        },
                      },
                    },
                  ],
                }),
              },
            },
          },
        },
      },
      select: {
        id: true,
        email: true,
        nombre: true,
        apellido: true,
        rol: true,
        activo: true,
        ultimoAcceso: true,
        createdAt: true,
        empresaId: true,
        membresiasOrganizacion: {
          where: { activa: true },
          select: {
            accesosEmpresa: {
              where: { organizacionEmpresaId, empresaId, activo: true },
              select: { rol: true, activo: true },
            },
          },
        },
      },
      orderBy: [{ nombre: 'asc' }, { apellido: 'asc' }],
    });
    return users.map((user: any) => this.withContextualRole(user));
  }

  // Operational assignment is based on the active organization-company access,
  // not the user's legacy company or role.
  async findOperationalResponsibles(
    empresaId: string,
    organizacionEmpresaId: string,
    establecimientoId?: string,
  ) {
    if (!empresaId || !organizacionEmpresaId) {
      throw new ForbiddenException('Se requiere un contexto de empresa activo');
    }
    if (establecimientoId) {
      const establishment = await this.prisma.establecimiento.findFirst({
        where: { id: establecimientoId, empresaId, activo: true },
        select: { id: true },
      });
      if (!establishment) return [];
    }

    const accesses = await this.prisma.accesoEmpresa.findMany({
      where: {
        empresaId,
        organizacionEmpresaId,
        activo: true,
        organizacionEmpresa: {
          estado: EstadoRelacionEmpresa.ACTIVA,
          empresa: { activa: true },
        },
        organizacionMiembro: { activa: true, usuario: { activo: true } },
        rol: { in: [Rol.ADMIN_EMPRESA, Rol.SUPERVISOR, Rol.TECNICO] },
        ...(establecimientoId && {
          OR: [
            { rol: { in: [Rol.ADMIN_EMPRESA, Rol.SUPERVISOR] } },
            {
              rol: Rol.TECNICO,
              establecimientos: {
                some: {
                  establecimientoId,
                  establecimiento: { empresaId, activo: true },
                },
              },
            },
          ],
        }),
      },
      select: {
        rol: true,
        activo: true,
        organizacionMiembro: {
          select: {
            usuario: {
              select: {
                id: true, email: true, nombre: true, apellido: true,
                ultimoAcceso: true, createdAt: true, empresaId: true,
              },
            },
          },
        },
      },
      orderBy: [
        { organizacionMiembro: { usuario: { nombre: 'asc' } } },
        { organizacionMiembro: { usuario: { apellido: 'asc' } } },
      ],
    });
    return accesses.map(({ rol, activo, organizacionMiembro }) => ({
      ...organizacionMiembro.usuario, rol, activo, empresaId,
    }));
  }

  /**
   * Obtener un usuario por ID
   */
  async findOne(id: string, empresaId?: string, organizacionId?: string, organizacionEmpresaId?: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: {
        id,
        ...(empresaId && { empresaId }),
        ...(organizacionId && organizacionEmpresaId
          ? {
              membresiasOrganizacion: {
                some: {
                  organizacionId,
                  activa: true,
                  accesosEmpresa: {
                    some: {
                      organizacionEmpresaId,
                      empresaId,
                      activo: true,
                      organizacionEmpresa: { estado: EstadoRelacionEmpresa.ACTIVA },
                    },
                  },
                },
              },
            }
          : organizacionId && { membresiasOrganizacion: { some: { organizacionId, activa: true } } }),
      },
      select: {
        id: true,
        email: true,
        nombre: true,
        apellido: true,
        rol: true,
        activo: true,
        ultimoAcceso: true,
        createdAt: true,
        updatedAt: true,
        empresaId: true,
        empresa: {
          select: {
            id: true,
            nombre: true,
          },
        },
        ...(organizacionId && organizacionEmpresaId && {
          membresiasOrganizacion: {
            where: { organizacionId, activa: true },
            select: {
              accesosEmpresa: {
                where: { organizacionEmpresaId, empresaId, activo: true },
                select: { rol: true, activo: true },
              },
            },
          },
        }),
      },
    });

    if (!usuario) {
      throw new NotFoundException('Usuario no encontrado');
    }

    return this.withContextualRole(usuario);
  }

  /**
   * Buscar usuario por email
   */
  async findByEmail(email: string) {
    return this.prisma.usuario.findUnique({
      where: { email: email.toLowerCase() },
    });
  }

  /**
   * Crear nuevo usuario
   */
  async create(
    createUsuarioDto: CreateUsuarioDto,
    empresaId: string,
    organizacionId?: string,
    organizacionEmpresaId?: string,
  ) {
    if (createUsuarioDto.rol === Rol.ADMIN_SAAS) {
      throw new ForbiddenException('Los Administradores SaaS sólo se aprovisionan mediante el CLI del servidor');
    }
    // Verificar que el email no existe
    const existingUser = await this.findByEmail(createUsuarioDto.email);
    if (existingUser) {
      throw new ConflictException('El email ya está registrado');
    }

    // Verificar que la empresa existe
    const empresa = await this.prisma.empresa.findUnique({
      where: { id: empresaId },
    });

    if (!empresa) {
      throw new BadRequestException('Empresa no encontrada');
    }

    if (organizacionId && organizacionEmpresaId) {
      const relacion = await this.prisma.organizacionEmpresa.findUnique({
        where: { id: organizacionEmpresaId },
        select: { id: true, organizacionId: true, empresaId: true, estado: true },
      });
      if (
        !relacion ||
        relacion.organizacionId !== organizacionId ||
        relacion.empresaId !== empresaId ||
        relacion.estado !== EstadoRelacionEmpresa.ACTIVA
      ) {
        throw new ForbiddenException('La empresa no pertenece a la organización activa');
      }
    }

    // Hash de la contraseña
    const hashedPassword = await bcrypt.hash(createUsuarioDto.password, 10);

    const usuario = await this.prisma.$transaction(async (tx) => {
      if (organizacionId && organizacionEmpresaId) {
        await this.commercialService().assertCapacityInTransaction(tx, organizacionId, 'usuarios');
      }
      const created = await tx.usuario.create({
        data: {
          email: createUsuarioDto.email.toLowerCase(),
          password: hashedPassword,
          nombre: createUsuarioDto.nombre,
          apellido: createUsuarioDto.apellido,
          rol: createUsuarioDto.rol || Rol.TECNICO,
          empresaId,
        },
        select: {
          id: true,
          email: true,
          nombre: true,
          apellido: true,
          rol: true,
          activo: true,
          createdAt: true,
          empresaId: true,
        },
      });

      if (organizacionId && organizacionEmpresaId) {
        const membership = await tx.organizacionMiembro.create({
          data: {
            id: randomUUID(),
            organizacionId,
            usuarioId: created.id,
            rol: RolOrganizacion.AUDITOR_ORGANIZACION,
            activa: true,
          },
        });
        await tx.accesoEmpresa.create({
          data: {
            id: randomUUID(),
            organizacionEmpresaId,
            organizacionMiembroId: membership.id,
            organizacionId,
            empresaId,
            rol: createUsuarioDto.rol || Rol.TECNICO,
            activo: true,
          },
        });
      }
      return created;
    });

    return usuario;
  }

  /**
   * Actualizar usuario
   */
  async update(id: string, updateUsuarioDto: UpdateUsuarioDto, empresaId?: string, organizacionId?: string, organizacionEmpresaId?: string) {
    const { rol, activo, nombre, apellido } = updateUsuarioDto;

    if (rol === Rol.ADMIN_SAAS) {
      throw new ForbiddenException('Los Administradores SaaS sólo se aprovisionan mediante el CLI del servidor');
    }

    if (organizacionId && organizacionEmpresaId) {
      if (nombre !== undefined || apellido !== undefined) {
        throw new ForbiddenException('El nombre y apellido son identidad global; deben modificarse mediante el perfil del usuario');
      }
      const access = await this.findScopedAccess(id, empresaId, organizacionId, organizacionEmpresaId);
      if (rol !== undefined || activo !== undefined) {
        await this.prisma.accesoEmpresa.update({
          where: { id: access.id },
          data: {
            ...(rol !== undefined ? { rol } : {}),
            ...(activo !== undefined ? { activo } : {}),
          },
        });
      }
      const identity = await this.readIdentity(id);
      return { ...identity, rol: rol ?? access.rol, activo: activo ?? access.activo };
    }

    return this.prisma.usuario.update({
      where: { id },
      data: {
        ...(nombre !== undefined ? { nombre } : {}),
        ...(apellido !== undefined ? { apellido } : {}),
        ...(rol !== undefined ? { rol } : {}),
        ...(activo !== undefined ? { activo } : {}),
      },
      select: { id: true, email: true, nombre: true, apellido: true, rol: true, activo: true, updatedAt: true, empresaId: true },
    });
  }

  /**
   * Cambiar contraseña
   */
  async changePassword(userId: string, changePasswordDto: ChangePasswordDto) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
      const usuario = await tx.usuario.findUnique({
        where: { id: userId },
      });

      if (!usuario) {
        throw new NotFoundException('Usuario no encontrado');
      }

      const isValid = await bcrypt.compare(changePasswordDto.currentPassword, usuario.password);
      if (!isValid) {
        throw new BadRequestException('La contraseña actual es incorrecta');
      }

      const hashedPassword = await bcrypt.hash(changePasswordDto.newPassword, 10);

      await tx.usuario.update({
        where: { id: userId },
        data: {
          password: hashedPassword,
          tokenVersion: { increment: 1 },
          refreshToken: null,
        },
      });
      await tx.solicitudRecuperacionContrasena.updateMany({
        where: { usuarioId: userId, usadoEn: null },
        data: { usadoEn: new Date() },
      });
    });

    return { message: 'Contraseña actualizada exitosamente' };
  }

  async adminChangePassword(id: string, empresaId: string, dto: AdminChangePasswordDto, organizacionId?: string, organizacionEmpresaId?: string) {
    void id;
    void empresaId;
    void dto;
    void organizacionId;
    void organizacionEmpresaId;
    throw new ForbiddenException('El cambio administrativo de contraseña global está bloqueado; el usuario debe usar recuperación segura');
  }

  /**
   * Desactivar usuario (soft delete)
   */
  async deactivate(id: string, empresaId?: string, organizacionId?: string, organizacionEmpresaId?: string) {
    const access = await this.findScopedAccess(id, empresaId, organizacionId, organizacionEmpresaId);
    await this.prisma.accesoEmpresa.update({ where: { id: access.id }, data: { activo: false } });
    const identity = await this.readIdentity(id);
    return { ...identity, rol: access.rol, activo: false };
  }

  /**
   * Reactivar usuario
   */
  async activate(id: string, empresaId?: string, organizacionId?: string, organizacionEmpresaId?: string) {
    const access = await this.findScopedAccess(id, empresaId, organizacionId, organizacionEmpresaId);
    await this.prisma.accesoEmpresa.update({ where: { id: access.id }, data: { activo: true } });
    const identity = await this.readIdentity(id);
    return { ...identity, rol: access.rol, activo: true };
  }

  /**
   * Eliminar usuario permanentemente
   */
  async remove(id: string, empresaId?: string, organizacionId?: string, organizacionEmpresaId?: string) {
    await this.findScopedAccess(id, empresaId, organizacionId, organizacionEmpresaId);
    throw new ForbiddenException('No se permite eliminar identidades desde una consultora; revoque el acceso contextual');
  }
}



