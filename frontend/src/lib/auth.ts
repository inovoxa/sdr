export function getToken(): string | null {
  return localStorage.getItem('chatwoot_token');
}

export function setToken(token: string) {
  localStorage.setItem('chatwoot_token', token);
}

export function clearToken() {
  localStorage.removeItem('chatwoot_token');
}

export function isAuthenticated(): boolean {
  return !!getToken();
}
