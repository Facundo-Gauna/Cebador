# Flujos de GitHub Actions pendientes de activar

Estos dos archivos van en `.github/workflows/`. Quedaron acá porque GitHub solo deja crear flujos de Actions a
quien tiene permiso sobre ellos, y eso lo tiene el dueño del repositorio.

Para activarlos, desde tu copia del repositorio:

```bash
git pull
mkdir -p .github/workflows
git mv setup/github-workflows/ci.yml setup/github-workflows/deploy.yml .github/workflows/
git rm -q setup/github-workflows/README.md
git commit -m "Enable GitHub Actions workflows"
git push
```

- `ci.yml` corre el lint, los tipos, las pruebas y el build de Cloudflare en cada push y pull request.
- `deploy.yml` publica en Cloudflare cuando CI pasa en `main`. No hace nada hasta que cargues los secretos
  `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` (ver "Publicar con GitHub Actions" en el README principal).
