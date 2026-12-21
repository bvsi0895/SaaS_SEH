import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiBody,
} from '@nestjs/swagger';
import { Rol } from '@prisma/client';
import { AuthService } from './auth.service';
import { LoginDto, RegisterDto, AuthResponseDto, RefreshTokenDto, RegisterConsultoraDto, VerifyEmailDto, ResendVerificationDto, PublicRegistrationResponseDto, RequestPasswordResetDto, ConfirmPasswordResetDto, PasswordResetResponseDto } from './dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { TenancyService } from '../tenancy/tenancy.service';
import { Roles } from './decorators/roles.decorator';
import { RolesGuard } from './guards/roles.guard';
import { PasswordRecoveryService } from './password-recovery.service';
import { AllowGlobalSaas } from './decorators/global-saas.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly tenancy: TenancyService,
    private readonly passwordRecovery: PasswordRecoveryService,
  ) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post('register')
  @Roles(Rol.ADMIN_EMPRESA)
  @ApiOperation({ summary: 'Registrar nuevo usuario' })
  @ApiResponse({
    status: 201,
    description: 'Usuario registrado exitosamente',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Datos inválidos' })
  @ApiResponse({ status: 409, description: 'Email ya registrado' })
  async register(
    @Body() registerDto: RegisterDto,
    @CurrentUser('empresaId') empresaId: string,
    @CurrentUser('organizacionId') organizacionId: string,
    @CurrentUser('organizacionEmpresaId') organizacionEmpresaId: string,
  ): Promise<AuthResponseDto> {
    return this.authService.register(registerDto, { empresaId, organizacionId, organizacionEmpresaId });
  }

  @Public()
  @Post('register-consultora')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Registrar una consultora con prueba de 15 días' })
  @ApiResponse({ status: 202, type: PublicRegistrationResponseDto })
  async registerConsultora(@Body() dto: RegisterConsultoraDto): Promise<PublicRegistrationResponseDto> {
    return this.authService.registerConsultora(dto);
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Verificar el correo de una consultora' })
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto.token);
  }

  @Public()
  @Post('resend-verification')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({ summary: 'Reenviar verificación sin revelar si el correo existe' })
  @ApiResponse({ status: 202, type: PublicRegistrationResponseDto })
  async resendVerification(@Body() dto: ResendVerificationDto): Promise<PublicRegistrationResponseDto> {
    return this.authService.resendEmailVerification(dto);
  }

  @Public()
  @Post('password-reset/request')
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Solicitar recuperación de contraseña sin revelar cuentas' })
  @ApiResponse({ status: 202, type: PasswordResetResponseDto })
  async requestPasswordReset(@Body() dto: RequestPasswordResetDto): Promise<PasswordResetResponseDto> {
    return this.passwordRecovery.requestPasswordReset(dto);
  }

  @Public()
  @Post('password-reset/confirm')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Establecer una nueva contraseña con un token de un solo uso' })
  @ApiResponse({ status: 200, description: 'Contraseña actualizada' })
  @ApiResponse({ status: 400, description: 'Token inválido, vencido o ya utilizado' })
  async confirmPasswordReset(@Body() dto: ConfirmPasswordResetDto) {
    return this.passwordRecovery.resetPassword(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Iniciar sesión' })
  @ApiResponse({
    status: 200,
    description: 'Login exitoso',
    type: AuthResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Credenciales inválidas' })
  async login(@Body() loginDto: LoginDto): Promise<AuthResponseDto> {
    return this.authService.login(loginDto);
  }

  @UseGuards(JwtAuthGuard)
  @AllowGlobalSaas()
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Obtener usuario actual' })
  @ApiResponse({
    status: 200,
    description: 'Datos del usuario actual',
  })
  @ApiResponse({ status: 401, description: 'No autenticado' })
  async getProfile(@CurrentUser() user: any) {
    return user;
  }

  @UseGuards(JwtAuthGuard)
  @AllowGlobalSaas()
  @Get('contextos')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listar contextos multiempresa autorizados' })
  async getContexts(@CurrentUser('id') usuarioId: string) {
    return this.tenancy.listForUser(usuarioId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('establecimientos')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Listar establecimientos autorizados del contexto activo' })
  async getEstablishments(
    @CurrentUser('accesoEmpresaId') accesoEmpresaId: string,
    @CurrentUser('empresaId') empresaId: string,
  ) {
    return this.tenancy.listEstablishmentsForAccess(accesoEmpresaId, empresaId);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refrescar token de acceso' })
  @ApiBody({ type: RefreshTokenDto })
  @ApiResponse({
    status: 200,
    description: 'Tokens refrescados',
  })
  @ApiResponse({ status: 401, description: 'Token de refresco inválido' })
  async refreshTokens(@Body() body: RefreshTokenDto) {
    return this.authService.refreshTokens(body.refreshToken);
  }

  @UseGuards(JwtAuthGuard)
  @AllowGlobalSaas()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cerrar sesión' })
  @ApiResponse({ status: 200, description: 'Sesión cerrada exitosamente' })
  async logout(@CurrentUser('id') userId: string) {
    await this.authService.logout(userId);
    return { message: 'Sesión cerrada exitosamente' };
  }
}
