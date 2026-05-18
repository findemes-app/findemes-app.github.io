import { icon } from "./icons.js?v=15";

export const AuthPanel = ({ auth }) => `
  <section class="auth-layout">
    <div class="auth-brand auth-hero">
      <div class="brand-lockup">
        <span class="app-mark large">${icon("wallet")}</span>
        <div>
          <strong>FindeMes</strong>
          <span>Finanzas personales simples</span>
        </div>
      </div>
      <span class="eyebrow">${icon("chart")} Control financiero moderno</span>
      <h1>Organizá tus gastos con claridad y proyección.</h1>
      <p>Registrá ingresos, gastos y presupuestos. Tus datos se sincronizan entre dispositivos con solo usuario y contraseña.</p>
      <div class="auth-benefits">
        <span>${icon("check")} Proyecciones mensuales</span>
        <span>${icon("check")} Presupuesto y ahorro</span>
        <span>${icon("check")} Acceso desde celu y compu</span>
      </div>
    </div>

    <section class="card auth-card">
      <div class="auth-card-head">
        <span class="eyebrow">Acceso seguro</span>
        <h2>${auth.mode === "signup" ? "Crear tu cuenta" : "Entrar a FindeMes"}</h2>
      </div>
      <div class="segmented">
        <button data-action="auth-mode" data-mode="signin" class="${auth.mode === "signin" ? "active" : ""}">Entrar</button>
        <button data-action="auth-mode" data-mode="signup" class="${auth.mode === "signup" ? "active" : ""}">Crear cuenta</button>
      </div>
      <form class="form-stack" data-form="auth">
        <label>Usuario
          <input name="login" autocomplete="username" required placeholder="Ej: diego" value="${auth.login || ""}" />
        </label>
        <label>Contrasena
          <input name="password" autocomplete="${auth.mode === "signup" ? "new-password" : "current-password"}" type="password" minlength="6" required placeholder="Minimo 6 caracteres" />
        </label>
        <button class="primary-btn auth-submit" type="submit">${icon("check")} ${auth.mode === "signup" ? "Crear cuenta gratis" : "Entrar"}</button>
      </form>
      ${
        auth.cloudReady
          ? `<p class="auth-note ok">${icon("check")} Sincronizacion activa entre dispositivos.</p>`
          : `<p class="auth-note warning">${icon("alert")} La sincronizacion en la nube no esta disponible ahora.</p>`
      }
      <button class="ghost-btn wide local-access" data-action="use-local">${icon("home")} Usar solo en este dispositivo</button>
    </section>
  </section>
`;
