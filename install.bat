@echo off
echo Installing n8n PDF to CSV Node...

REM Check if pnpm is installed
pnpm --version >nul 2>&1
if errorlevel 1 (
    echo pnpm is not installed. Installing pnpm...
    npm install -g pnpm
)

REM Install dependencies
echo Installing dependencies...
pnpm install

REM Build the node
echo Building the node...
pnpm build

if errorlevel 0 (
    echo ✅ Build successful!
    echo.
    echo Installation complete! 🎉
    echo.
    echo To use this node in n8n:
    echo 1. Copy the dist/ folder to your n8n custom nodes directory
    echo 2. Or publish to npm and install via n8n Community Nodes
    echo.
    echo For development:
    echo - Run 'pnpm dev' for watch mode
    echo - Run 'pnpm lint' to check code quality
    echo - Run 'pnpm lintfix' to auto-fix linting issues
) else (
    echo ❌ Build failed. Please check the error messages above.
    exit /b 1
)

pause
