/**
 * Plain module: a `'use server'` file may only export async functions, so the
 * action's state shape and its initial value live here instead.
 */
export type LoginState = { message: string };

export const emptyLogin: LoginState = { message: '' };
