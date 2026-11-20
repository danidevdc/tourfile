# Protección de ramas

`master` es la rama de release y `develop` la de integración. Ninguna debe recibir pushes directos. Este documento describe la protección recomendada en GitHub y cómo aplicarla con un script idempotente.

Repo: **`danidevdc/tourfile`**

---

## Configuración recomendada

Aplicar a **`master`** y **`develop`**:

| Regla | Valor recomendado | Motivo |
| --- | --- | --- |
| Require a pull request before merging | ✅ Activado | Todo cambio pasa por PR y revisión |
| Required approvals | **1** | Evita merges sin revisión |
| Dismiss stale pull request approvals | ✅ Activado | Un push nuevo invalida la aprobación anterior |
| Require status checks to pass | ✅ Activado | El CI debe estar en verde |
| Required check | **`CI - Tests`** | Workflow `.github/workflows/test.yml` |
| Require branches to be up to date | ✅ Activado | Evita merges con base vieja |
| Require conversation resolution | ✅ Activado | No quedan comentarios abiertos |
| Do not allow force pushes | ✅ Bloqueado | Protege el historial compartido |
| Do not allow deletions | ✅ Bloqueado | Evita borrar la rama por accidente |
| Include administrators | ✅ Activado | Las reglas también aplican a admins |
| Require linear history | ⚪ Opcional | Útil si se exige historial limpio; puede chocar con merges de release |
| Require deployments to succeed | ⚪ No configurado | No hay entorno de deployment obligatorio |

> **Nota sobre el check requerido:** GitHub muestra los checks por el nombre del job. Si en la lista de checks aparece como **`CI - Tests / test`** o solo **`test`**, usa ese nombre exacto con `-RequiredCheck`. Un contexto que nunca se reporta deja el PR bloqueado para siempre.

---

## Requisitos

1. Tener permisos de **admin** en el repositorio (branch protection lo exige).
2. Tener instalado [GitHub CLI](https://cli.github.com/).
3. Autenticarse:

   ```powershell
   gh auth login
   gh auth status
   ```

   Elegí GitHub.com, HTTPS y autenticación por navegador o token con scope `repo` (y `admin:repo_hook` no es necesario para este script).

4. En repos privados, la protección de ramas puede requerir un plan GitHub Pro/Team/Enterprise.

---

## Aplicar la protección

El script es **idempotente**: usa `PUT` sobre el endpoint de protección, por lo que ejecutarlo varias veces deja el mismo estado.

```powershell
# Valores por defecto: owner danidevdc, repo tourfile, ramas master y develop
.\scripts\protect-branches.ps1

# Ver el payload sin aplicar cambios
.\scripts\protect-branches.ps1 -DryRun

# Exigir historial lineal (opcional)
.\scripts\protect-branches.ps1 -RequireLinearHistory

# Otro repo o check
.\scripts\protect-branches.ps1 -Owner mi-org -Repo mi-repo -RequiredCheck "test"
```

Parámetros disponibles:

| Parámetro | Default | Descripción |
| --- | --- | --- |
| `-Owner` | `danidevdc` | Dueño u organización del repo |
| `-Repo` | `tourfile` | Nombre del repo |
| `-Branches` | `master`, `develop` | Ramas a proteger |
| `-RequiredCheck` | `CI - Tests` | Contexto del check requerido |
| `-RequiredApprovals` | `1` | Aprobaciones mínimas (0–6) |
| `-RequireLinearHistory` | desactivado | Exige historial lineal |
| `-DryRun` | desactivado | Muestra el JSON y no llama a GitHub |

Si `gh` no está instalado o no está autenticado, el script termina con un mensaje claro y código de salida distinto de cero. No imprime tokens.

---

## Verificar

```powershell
gh api repos/danidevdc/tourfile/branches/master/protection
gh api repos/danidevdc/tourfile/branches/develop/protection
```

O en GitHub: **Settings → Branches → Branch protection rules**.

Para comprobar el estado del CI:

```powershell
gh run list --workflow "CI - Tests" --limit 5
```

---

## Flujo de trabajo esperado

```text
feature/*  ──PR──▶  develop  ──PR de release (merge)──▶  master
```

- **Nunca** commit directo a `master` ni a `develop`.
- **Nunca** `force push` ni borrar esas ramas.
- El release a `master` se hace con un **merge desde `develop`** (PR de release).
- El PR debe pasar `CI - Tests` (typecheck, lint, tests y build) antes del merge.

---

## Solución de problemas

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `gh: command not found` | GitHub CLI no instalado | Instalar desde https://cli.github.com/ |
| `gh auth status` falla | Sesión no iniciada | `gh auth login` |
| `HTTP 404` al aplicar | Rama inexistente o sin permisos | Verificar nombre de rama y permisos de admin |
| `HTTP 403` | Plan/permisos insuficientes | Usar un repo con branch protection disponible o pedir admin |
| El PR queda bloqueado por un check inexistente | Contexto mal escrito | Ajustar `-RequiredCheck` al nombre real del check |
| `Resource not accessible by integration` | Token sin scope | `gh auth refresh -s repo` |

---

## Referencias

- GitHub Docs: [About protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
- GitHub Docs: [Branch protection REST API](https://docs.github.com/en/rest/branches/branch-protection)
- Workflow del repo: `.github/workflows/test.yml`
