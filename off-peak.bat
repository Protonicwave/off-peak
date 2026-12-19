@echo off
title Off-Peak
cd /d "%~dp0"

rem If it is already running, just open it.
curl -s http://localhost:3000 | find "<title>Off-Peak" >nul && (
  start "" http://localhost:3000
  exit /b 0
)

where node >nul 2>nul || (echo Off-Peak needs Node.js 24 or later: https://nodejs.org/ & goto failed)
where pnpm >nul 2>nul || (echo Off-Peak needs pnpm: https://pnpm.io/installation & goto failed)
where docker >nul 2>nul || (echo Off-Peak needs Docker Desktop: https://www.docker.com/ & goto failed)

docker info >nul 2>nul && goto ready
echo Starting Docker Desktop. This can take a few minutes.
docker desktop start || goto failed

:ready
docker compose up -d --wait || goto failed
call pnpm install --frozen-lockfile || goto failed
call pnpm build || goto failed

rem Open the page as soon as the server answers.
start "" /b cmd /c "curl -s -o nul --retry 30 --retry-delay 1 --retry-connrefused http://localhost:3000 && start http://localhost:3000"
echo.
echo Close this window to stop Off-Peak.
call pnpm start

:failed
echo.
echo Off-Peak has stopped. Any reason is shown above.
pause
exit /b 1
