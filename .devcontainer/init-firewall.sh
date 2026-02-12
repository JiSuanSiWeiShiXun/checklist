#!/bin/bash
# 限制容器内访问外部网站的端口
# Firewall initialization script for Claude Code devcontainer
# This script sets up network security rules to restrict outbound connections

set -e

echo "🔒 Initializing firewall rules for Claude Code sandbox..."

# Check if running with sufficient privileges
if ! sudo -n true 2>/dev/null; then
    echo "⚠️  Warning: Cannot configure firewall without sudo privileges"
    echo "   Container will run without network restrictions"
    exit 0
fi

# Flush existing rules
sudo iptables -F OUTPUT 2>/dev/null || true
sudo iptables -P OUTPUT ACCEPT 2>/dev/null || true

# Allow loopback
sudo iptables -A OUTPUT -o lo -j ACCEPT 2>/dev/null || true

# Allow established connections
sudo iptables -A OUTPUT -m state --state ESTABLISHED,RELATED -j ACCEPT 2>/dev/null || true

# Allow DNS
sudo iptables -A OUTPUT -p udp --dport 53 -j ACCEPT 2>/dev/null || true
sudo iptables -A OUTPUT -p tcp --dport 53 -j ACCEPT 2>/dev/null || true

# Allow SSH
sudo iptables -A OUTPUT -p tcp --dport 22 -j ACCEPT 2>/dev/null || true

# Allow HTTPS (443) for:
# - Claude API proxy (api.laozhang.ai)
# - npm registry (registry.npmjs.org)
# - GitHub (github.com, api.github.com)
sudo iptables -A OUTPUT -p tcp --dport 443 -j ACCEPT 2>/dev/null || true

# Allow HTTP (80) for package managers
sudo iptables -A OUTPUT -p tcp --dport 80 -j ACCEPT 2>/dev/null || true

# Log and drop everything else (optional - comment out if too restrictive)
sudo iptables -A OUTPUT -j LOG --log-prefix "DROPPED: " --log-level 4 2>/dev/null || true
sudo iptables -A OUTPUT -j DROP 2>/dev/null || true

echo "✅ Firewall rules configured successfully"
echo "   Allowed: DNS, SSH, HTTP/HTTPS"
echo "   Container is ready for Claude Code with --dangerously-skip-permissions"
