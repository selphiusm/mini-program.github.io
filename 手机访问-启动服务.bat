@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PY=C:\Users\DCX\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
if not exist "%PY%" set "PY=python"

echo ============================================================
echo   期末复习小程序 - 手机 / 平板访问
echo ============================================================
echo.
echo 1. 电脑和手机 / 平板连接到同一个 Wi-Fi。
echo 2. 在手机浏览器中打开下面任意一个地址：
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -ne '127.0.0.1' -and $_.AddressState -eq 'Preferred' } | Sort-Object InterfaceMetric | Select-Object -First 4 | ForEach-Object { '    http://' + $_.IPAddress + ':8080/' }"
echo.
echo 3. 首次启动如果 Windows 防火墙弹窗，请勾选“专用网络”并允许访问。
echo 4. 保持本窗口开启；关闭窗口或按 Ctrl+C 即可停止。
echo.
echo 正在启动本地服务，请稍候...
echo.
"%PY%" -m http.server 8080 --bind 0.0.0.0
pause
