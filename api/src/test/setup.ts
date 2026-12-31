/**
 * Setup por arquivo de teste: garante configuracao minima de ambiente.
 */

process.env['NODE_ENV'] = 'test';
process.env['LOG_LEVEL'] ??= 'silent';
// Os testes falam http com `app.inject`, entao o atributo Secure e verificado
// pela string do Set-Cookie, nao pelo transporte.
process.env['COOKIE_SECURE'] ??= 'true';
