import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsuariosModule } from './usuarios/usuarios.module';
import { EmpresasModule } from './empresas/empresas.module';
import { ChecklistsModule } from './checklists/checklists.module';
import { InspeccionesModule } from './inspecciones/inspecciones.module';
import { HallazgosModule } from './hallazgos/hallazgos.module';
import { AccionesCorrectivasModule } from './acciones-correctivas/acciones-correctivas.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { ReportesModule } from './reportes/reportes.module';
import { TenancyModule } from './tenancy/tenancy.module';
import { AdministracionModule } from './administracion/administracion.module';
import { SaasModule } from './saas/saas.module';
import { ActividadesTecnicasModule } from './actividades-tecnicas/actividades-tecnicas.module';
import { HealthController } from './health.controller';
import { validateEnvironment } from './config/env.validation';

@Module({
  imports: [
    // Configuración de variables de entorno
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: validateEnvironment,
    }),

    // Rate limiting (protección contra ataques de fuerza bruta)
    ThrottlerModule.forRoot([{
      ttl: parseInt(process.env.RATE_LIMIT_TTL || '60', 10) * 1000,
      limit: parseInt(process.env.RATE_LIMIT_MAX || '100', 10),
    }]),
    ScheduleModule.forRoot(),

    // Módulos de la aplicación
    PrismaModule,
    AuthModule,
    UsuariosModule,
    EmpresasModule,
    ChecklistsModule,
    InspeccionesModule,
    HallazgosModule,
    AccionesCorrectivasModule,
    DashboardModule,
    ReportesModule,
    TenancyModule,
    AdministracionModule,
    SaasModule,
    ActividadesTecnicasModule,
  ],
  controllers: [HealthController],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}


