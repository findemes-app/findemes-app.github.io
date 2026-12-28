import { icon } from "./icons.js?v=15";

export const AuthPanel = ({ auth }) => `
  <section class="auth-layout">
    <section class="card auth-card">
      <div class="auth-card-head">
        
        <h2>${auth.mode === "signup" ? "Creá tu cuenta" : "¡Hola de nuevo!"}</h2>
      </div>
      <div class="segmented">
        <button data-action="auth-mode" data-mode="signin" class="${auth.mode === "signin" ? "active" : ""}">Entrar</button>
        <button data-action="auth-mode" data-mode="signup" class="${auth.mode === "signup" ? "active" : ""}">Crear cuenta</button>
      </div>
      <form class="form-stack" data-form="auth">
        <label>Usuario
          <input name="login" autocomplete="username" required placeholder="Tu usuario" value="${String(auth.login || "").replaceAll("&","&amp;").replaceAll('"',"&quot;").replaceAll("<","&lt;")}" />
        </label>
        <label>Contraseña
          <input name="password" autocomplete="${auth.mode === "signup" ? "new-password" : "current-password"}" type="password" minlength="6" required placeholder="Mínimo 6 caracteres" />
        </label>
        <button class="primary-btn auth-submit" type="submit">${icon("check")} ${auth.mode === "signup" ? "Crear cuenta gratis" : "Entrar"}</button>
      </form>
      ${
        auth.cloudReady
          ? `<p class="auth-note ok">${icon("check")} Sincronización activa entre dispositivos.</p>`
          : `<p class="auth-note warning">${icon("alert")} La sincronización en la nube no está disponible ahora.</p>`
      }
      <button class="ghost-btn wide local-access" data-action="use-local">${icon("home")} Usar solo en este dispositivo</button>
    </section>
  </section>
`;
