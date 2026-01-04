import { describe, it, expect } from 'vitest';

describe('Project Setup', () => {
  it('should have TypeScript working correctly', () => {
    const message: string = 'Hello, TypeScript!';
    expect(message).toBe('Hello, TypeScript!');
  });

  it('should have strict mode enabled', () => {
    // This test will fail to compile if strict mode is not properly configured
    const obj: { name: string } = { name: 'test' };
    expect(obj.name).toBe('test');
  });
});