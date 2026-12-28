// 휴대폰·태블릿이 접속할 이 컴퓨터의 주소. QR 코드는 맨 앞 주소를 담으므로, 진짜 와이파이·랜선 주소가 먼저 와야 한다.
// 윈도우에는 가상 어댑터(Hyper-V·WSL·VirtualBox·VMware·VPN)가 흔하고, 그 주소로는 휴대폰이 들어올 수 없다.
const os = require('os');
const VIRTUAL_NAME = /vethernet|virtualbox|vmware|vmnet|hyper-v|wsl|docker|vpn|tailscale|zerotier|hamachi|radmin|loopback|bluetooth|^(utun|tun|tap|bridge|awdl|llw)\d*$/i;
const VIRTUAL_MAC = /^(0a:00:27|08:00:27|00:50:56|00:0c:29|00:05:69|00:1c:14|00:15:5d)/i;   // VirtualBox · VMware · Hyper-V
function rank(name, n) {
  if (n.address.startsWith('169.254.')) return 5;   // 주소를 못 받은 어댑터
  if (VIRTUAL_NAME.test(name) || VIRTUAL_MAC.test(n.mac || '') || n.address.startsWith('192.168.56.')) return 4;
  if (n.address.startsWith('192.168.')) return 0;   // 교회·가정 공유기
  if (n.address.startsWith('10.')) return 1;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(n.address)) return 2;
  return 3;
}
function lanAddresses(ifaces = os.networkInterfaces()) {
  const found = [];
  for (const [name, list] of Object.entries(ifaces))
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal) found.push({ ip: n.address, r: rank(name, n) });
  return found.sort((a, b) => a.r - b.r).map(x => x.ip);
}
module.exports = { lanAddresses };
