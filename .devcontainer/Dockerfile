FROM ubuntu:24.04

# Set environment variables
ENV DEBIAN_FRONTEND=noninteractive
ENV NODE_VERSION=24

# Install system dependencies and tools
RUN apt-get update && apt-get install -y \
    git \
    curl \
    wget \
    sudo \
    ca-certificates \
    ripgrep \
    fd-find \
    jq \
    tree \
    bat \
    htop \
    unzip \
    zsh \
    iptables \
    iproute2 \
    build-essential \
    && rm -rf /var/lib/apt/lists/*

# Install Node.js 24 LTS
RUN curl -fsSL https://deb.nodesource.com/setup_${NODE_VERSION}.x | bash - && \
    apt-get install -y nodejs && \
    rm -rf /var/lib/apt/lists/*

# Install Go (latest stable version)
RUN ARCH=$(dpkg --print-architecture) && \
    GO_VERSION=$(curl -s https://go.dev/VERSION?m=text | head -n 1) && \
    wget -q https://go.dev/dl/${GO_VERSION}.linux-${ARCH}.tar.gz && \
    tar -C /usr/local -xzf ${GO_VERSION}.linux-${ARCH}.tar.gz && \
    rm ${GO_VERSION}.linux-${ARCH}.tar.gz

# Add Go to PATH
ENV PATH="/usr/local/go/bin:${PATH}"
ENV GOPATH="/root/go"
ENV PATH="${GOPATH}/bin:${PATH}"

# Install Protocol Buffers compiler (protoc)
RUN ARCH=$(dpkg --print-architecture) && \
    if [ "$ARCH" = "amd64" ]; then PROTOC_ARCH="x86_64"; else PROTOC_ARCH="aarch_64"; fi && \
    PROTOC_VERSION=$(curl -s https://api.github.com/repos/protocolbuffers/protobuf/releases/latest | grep '"tag_name"' | head -n 1 | cut -d '"' -f 4) && \
    wget -q https://github.com/protocolbuffers/protobuf/releases/download/${PROTOC_VERSION}/protoc-${PROTOC_VERSION#v}-linux-${PROTOC_ARCH}.zip && \
    unzip -q protoc-${PROTOC_VERSION#v}-linux-${PROTOC_ARCH}.zip -d /usr/local && \
    rm protoc-${PROTOC_VERSION#v}-linux-${PROTOC_ARCH}.zip && \
    chmod +x /usr/local/bin/protoc

# Install gRPC Go plugin
RUN go install google.golang.org/protobuf/cmd/protoc-gen-go@latest && \
    go install google.golang.org/grpc/cmd/protoc-gen-go-grpc@latest

# Install Claude Code globally
RUN npm install -g @anthropic-ai/claude-code

RUN npm install -g @openai/codex

# Install uv (Python package manager) as root
RUN curl -LsSf https://astral.sh/uv/install.sh | sh && \
    cp /root/.local/bin/uv /usr/local/bin/uv && \
    cp /root/.local/bin/uvx /usr/local/bin/uvx

# Create non-root user (handle existing ubuntu user with UID/GID 1000)
ARG USERNAME=node
ARG USER_UID=1000
ARG USER_GID=1000

# Remove existing user/group with UID/GID 1000 if exists, then create node user
RUN (userdel -r $(getent passwd $USER_UID | cut -d: -f1) 2>/dev/null || true) && \
    (groupdel $(getent group $USER_GID | cut -d: -f1) 2>/dev/null || true) && \
    groupadd --gid $USER_GID $USERNAME && \
    useradd --uid $USER_UID --gid $USER_GID -m -s /bin/zsh $USERNAME && \
    echo "$USERNAME ALL=(ALL) NOPASSWD:ALL" >> /etc/sudoers

# Set up Go path for node user
ENV GOPATH="/home/$USERNAME/go"
ENV PATH="${GOPATH}/bin:${PATH}"

# Set up workspace directory
RUN mkdir -p /workspace && chown -R $USERNAME:$USERNAME /workspace
WORKDIR /workspace

# Switch to node user for development
USER $USERNAME

# Copy plugin installation script
COPY --chown=$USERNAME:$USERNAME everything-claude-code.sh /tmp/everything-claude-code.sh
RUN chmod +x /tmp/everything-claude-code.sh
# Install Claude Code plugins
RUN /tmp/everything-claude-code.sh && rm /tmp/everything-claude-code.sh

# Install gRPC Python plugin using uv
RUN uv tool install grpcio-tools

# Install specify-cli using uv
RUN uv tool install specify-cli --from git+https://github.com/github/spec-kit.git

# Add uv tools to PATH
ENV PATH="/home/$USERNAME/.local/bin:${PATH}"

# Set up shell
ENV SHELL=/bin/zsh

CMD claude --dangerously-skip-permissions