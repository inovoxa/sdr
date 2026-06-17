import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Target } from 'lucide-react';
import { setToken } from '../lib/auth';
import { api } from '../lib/api';

export default function Login() {
  const navigate = useNavigate();
  const [token, setTokenValue] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      await api.get('/api/dashboard/stats', {
        headers: { Authorization: `Bearer ${token.trim()}` },
      });
      setToken(token.trim());
      navigate('/');
    } catch {
      setError('Token inválido. Use o token de acesso do seu perfil Chatwoot.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-50 to-white flex items-center justify-center p-4 dark:from-gray-900 dark:to-gray-800">
      <div className="bg-white rounded-2xl shadow-lg border border-gray-200 w-full max-w-md p-8 dark:bg-gray-800 dark:border-gray-700">
        <div className="text-center mb-8">
          <div className="w-14 h-14 bg-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Target className="w-7 h-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">SDR Inovoxa</h1>
          <p className="text-gray-500 text-sm mt-1 dark:text-gray-400">Prospecção B2B com Inteligência Artificial</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1 dark:text-gray-300">
              Token de Acesso Chatwoot
            </label>
            <input
              type="password"
              value={token}
              onChange={(e) => setTokenValue(e.target.value)}
              placeholder="Cole seu token aqui..."
              className="w-full border border-gray-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:bg-gray-900 dark:border-gray-600 dark:text-gray-100 dark:placeholder-gray-500"
              required
            />
            <p className="text-xs text-gray-500 mt-1 dark:text-gray-400">
              Encontre em: Chatwoot → Perfil → Token de Acesso
            </p>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-700 dark:bg-red-900/30 dark:border-red-800 dark:text-red-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !token.trim()}
            className="w-full btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Verificando...' : 'Entrar'}
          </button>
        </form>
      </div>
    </div>
  );
}
