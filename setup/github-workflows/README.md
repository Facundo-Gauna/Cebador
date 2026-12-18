# Workflow change waiting to be moved

GitHub does not let Claude change files in `.github/workflows`, so the new CI
workflow waits here. On this pull request's branch, run:

```bash
git fetch origin
git switch fix/sonar-findings
git pull
git mv -f setup/github-workflows/ci.yml .github/workflows/ci.yml
git rm .github/workflows/deploy.yml setup/github-workflows/README.md
git commit -m "Run the deploy as a job of CI and install without scripts"
git push
```

After the push the pull request runs the new CI. This folder disappears with it.
