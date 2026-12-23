# 清单云安装与本机演练

为 PR #12 增加 qingdan-cloud 的服务器安装、数据库隔离、nginx 独立路由和备份恢复文件。服务监听地址支持环境变量，默认保持 127.0.0.1:8097。所有安装与退回操作只在本机一次性容器中演练，不连接腾讯云。

## 范围

- `/opt/qingdan` 独立目录和独立 Compose 项目
- 复用 Hubu PostgreSQL 17.12 和固定 alpine 运行镜像
- qingdan 数据库、属主和最小运行权限
- AppSecret 安全写入、stable token 复核、备份恢复
- nginx 路由可独立应用和退回
- 本机演练记录和中文操作说明
