#!/bin/bash
set -e

echo "🚀 Installing Claude Code plugins..."

# 设置 Claude 配置目录
CLAUDE_DIR="${HOME}/.claude"
SETTINGS_FILE="${CLAUDE_DIR}/settings.json"
PLUGINS_DIR="${CLAUDE_DIR}/plugins"
RULES_DIR="${CLAUDE_DIR}/rules"

# 创建必要的目录
mkdir -p "${CLAUDE_DIR}"
mkdir -p "${PLUGINS_DIR}"
mkdir -p "${RULES_DIR}"

echo "📁 Created Claude directories"

# 初始化 settings.json（如果不存在）
if [ ! -f "${SETTINGS_FILE}" ]; then
    echo '{}' > "${SETTINGS_FILE}"
    echo "✅ Created settings.json"
fi

# 使用 Node.js 来安全地修改 JSON 配置
node << 'EOF'
const fs = require('fs');
const path = require('path');

const settingsFile = path.join(process.env.HOME, '.claude', 'settings.json');
let settings = {};

// 读取现有配置
if (fs.existsSync(settingsFile)) {
    try {
        settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    } catch (e) {
        console.log('⚠️  Invalid settings.json, creating new one');
        settings = {};
    }
}

// 添加 marketplace
if (!settings.extraKnownMarketplaces) {
    settings.extraKnownMarketplaces = {};
}

settings.extraKnownMarketplaces['everything-claude-code'] = {
    source: {
        source: 'github',
        repo: 'affaan-m/everything-claude-code'
    }
};

// 启用插件
if (!settings.enabledPlugins) {
    settings.enabledPlugins = {};
}

settings.enabledPlugins['everything-claude-code@everything-claude-code'] = true;

// 写回配置
fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
console.log('✅ Updated settings.json with plugin configuration');
EOF

# 克隆插件仓库到插件目录
PLUGIN_DIR="${PLUGINS_DIR}/everything-claude-code@everything-claude-code"

if [ -d "${PLUGIN_DIR}" ]; then
    echo "🔄 Plugin directory exists, updating..."
    cd "${PLUGIN_DIR}"
    git pull
else
    echo "📦 Cloning plugin repository..."
    git clone https://github.com/affaan-m/everything-claude-code.git "${PLUGIN_DIR}"
fi

echo "✅ Plugin installed to ${PLUGIN_DIR}"

# 手动安装 rules（插件系统不会自动安装）
echo "📋 Installing rules..."

TEMP_DIR="/tmp/ecc-rules-$$"
git clone https://github.com/affaan-m/everything-claude-code.git "${TEMP_DIR}"

# 安装 common rules（必需）
if [ -d "${TEMP_DIR}/rules/common" ]; then
    cp -r "${TEMP_DIR}/rules/common/"* "${RULES_DIR}/"
    echo "✅ Installed common rules"
fi

# 安装 TypeScript rules
if [ -d "${TEMP_DIR}/rules/typescript" ]; then
    cp -r "${TEMP_DIR}/rules/typescript/"* "${RULES_DIR}/"
    echo "✅ Installed TypeScript rules"
fi

# 安装 Python rules
if [ -d "${TEMP_DIR}/rules/python" ]; then
    cp -r "${TEMP_DIR}/rules/python/"* "${RULES_DIR}/"
    echo "✅ Installed Python rules"
fi

# 安装 Go rules
if [ -d "${TEMP_DIR}/rules/golang" ]; then
    cp -r "${TEMP_DIR}/rules/golang/"* "${RULES_DIR}/"
    echo "✅ Installed Go rules"
fi

# 清理临时目录
rm -rf "${TEMP_DIR}"

echo ""
echo "🎉 Installation complete!"
echo ""
echo "📊 Summary:"
echo "  - Plugin: everything-claude-code"
echo "  - Location: ${PLUGIN_DIR}"
echo "  - Rules: ${RULES_DIR}"
echo ""
echo "🔍 Verify installation:"
echo "  claude --version"
echo "  ls -la ${CLAUDE_DIR}"
echo ""
echo "💡 Available commands:"
echo "  /plan \"Add user authentication\""
echo "  /tdd \"Implement login feature\""
echo "  /code-review"
echo ""
