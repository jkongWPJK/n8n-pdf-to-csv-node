#!/bin/bash

# n8n PDF to CSV Node Installation Script
echo "Installing n8n PDF to CSV Node..."

# Check if pnpm is installed
if ! command -v pnpm &> /dev/null; then
    echo "pnpm is not installed. Installing pnpm..."
    npm install -g pnpm
fi

# Install dependencies
echo "Installing dependencies..."
pnpm install

# Build the node
echo "Building the node..."
pnpm build

# Check if build was successful
if [ $? -eq 0 ]; then
    echo "✅ Build successful!"
    echo ""
    echo "Installation complete! 🎉"
    echo ""
    echo "To use this node in n8n:"
    echo "1. Copy the dist/ folder to your n8n custom nodes directory"
    echo "2. Or publish to npm and install via n8n Community Nodes"
    echo ""
    echo "For development:"
    echo "- Run 'pnpm dev' for watch mode"
    echo "- Run 'pnpm lint' to check code quality"
    echo "- Run 'pnpm lintfix' to auto-fix linting issues"
else
    echo "❌ Build failed. Please check the error messages above."
    exit 1
fi
