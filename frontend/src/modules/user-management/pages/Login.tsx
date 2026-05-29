import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../context/AuthContext';
import { isSsoEnabled } from '../services/authService';
import './Login.css';
import loginBackgroundImage from '../../../public/images/1-login-1-bg.jpg';
import fusoLogo from '../../../public/images/favicon.svg';

const Login: React.FC = () => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const startSsoLogin = () => {
    const pathPrefix = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
    const afterLogin = `${window.location.origin}${pathPrefix}/`;
    const startUrl = new URL(
      `oauth2/start?rd=${encodeURIComponent(afterLogin)}`,
      `${window.location.origin}${import.meta.env.BASE_URL || '/'}`
    );
    window.location.assign(startUrl.href);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const result = await login(email, password);
      if (result.success) {
        navigate('/');
      } else {
        setError(result.error || t('auth.loginFailed'));
      }
    } catch (err: any) {
      setError(err.message || t('auth.loginFailed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="login-page"
      style={{
        backgroundImage: `linear-gradient(120deg, rgba(0, 14, 40, 0.56), rgba(1, 55, 108, 0.34)), url(${loginBackgroundImage})`
      }}
    >
      <div className="login-card">
        <div className="login-brand">
          <img src={fusoLogo} alt="FUSO logo" className="login-brand-logo" />
          <div className="login-brand-name">{t('auth.brandName')}</div>
        </div>
        <h2 className="login-title">{t('auth.title')}</h2>
        <p className="login-subtitle">{t('auth.subtitle')}</p>
        {isSsoEnabled() && (
          <button
            type="button"
            className="login-sso"
            onClick={startSsoLogin}
          >
            {t('auth.ssoLogin')}
          </button>
        )}
        {isSsoEnabled() && (
          <div className="login-divider" aria-hidden="true">
            <span>{t('auth.orContinueWith')}</span>
          </div>
        )}
        {error && (
          <div className="login-error">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="login-form">
          <div className="login-field">
            <label htmlFor="login-email">{t('auth.username')}</label>
            <input
              id="login-email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="login-input"
              placeholder={t('auth.usernamePlaceholder')}
            />
          </div>
          <div className="login-field">
            <label htmlFor="login-password">{t('auth.password')}</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="login-input"
              placeholder={t('auth.passwordPlaceholder')}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="login-submit"
          >
            {loading ? t('auth.loggingIn') : t('auth.login')}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;

