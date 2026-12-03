const {
  hashPassword,
  comparePassword,
  isBcryptHash
} = require('../../src/utils/hash.util');

describe('hash.util - Utilidades de encriptación de contraseñas', () => {
  describe('hashPassword', () => {
    test('debe generar un hash bcrypt distinto a la contraseña original', async () => {
      // Arrange
      const passwordPlano = 'MiClaveSegura123';

      // Act
      const hash = await hashPassword(passwordPlano);

      // Assert
      expect(hash).toBeDefined();
      expect(hash).not.toBe(passwordPlano);
      expect(isBcryptHash(hash)).toBe(true);
    });

    test('debe lanzar error si la contraseña está vacía o no es un string', async () => {
      await expect(hashPassword('')).rejects.toThrow(
        'La contraseña debe ser una cadena de texto válida'
      );
      await expect(hashPassword(null)).rejects.toThrow(
        'La contraseña debe ser una cadena de texto válida'
      );
      await expect(hashPassword(123456)).rejects.toThrow(
        'La contraseña debe ser una cadena de texto válida'
      );
    });
  });

  describe('comparePassword', () => {
    test('debe retornar true cuando la contraseña coincide con el hash', async () => {
      const passwordPlano = 'FitApp2026!';
      const hash = await hashPassword(passwordPlano);

      const coincide = await comparePassword(passwordPlano, hash);

      expect(coincide).toBe(true);
    });

    test('debe retornar false cuando la contraseña es incorrecta', async () => {
      const hash = await hashPassword('ClaveCorrecta');

      const coincide = await comparePassword('ClaveIncorrecta', hash);

      expect(coincide).toBe(false);
    });

    test('debe retornar false si falta la contraseña o el hash', async () => {
      expect(await comparePassword('', '$2b$10$hash')).toBe(false);
      expect(await comparePassword('clave', null)).toBe(false);
    });
  });

  describe('isBcryptHash', () => {
    test('debe identificar correctamente si una cadena es un hash bcrypt', async () => {
      const hashReal = await hashPassword('Prueba123');

      expect(isBcryptHash(hashReal)).toBe(true);
      expect(isBcryptHash('texto-plano')).toBe(false);
      expect(isBcryptHash('')).toBe(false);
      expect(isBcryptHash(null)).toBe(false);
    });
  });
});
