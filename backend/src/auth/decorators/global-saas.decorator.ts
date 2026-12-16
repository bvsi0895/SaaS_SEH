import { SetMetadata } from '@nestjs/common';

export const ALLOW_GLOBAL_SAAS = 'allow-global-saas';

/** Permite una operación de identidad sin resolver un contexto operativo. */
export const AllowGlobalSaas = () => SetMetadata(ALLOW_GLOBAL_SAAS, true);
