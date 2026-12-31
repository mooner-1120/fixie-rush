// 게임패드 읽기. 화면을 건드리지 않아 node에서도 테스트한다.
// shortcut: 브라우저가 표준 배열로 알려 주는 패드만 단추 위치가 맞는다. 안 맞는 기종이 나오면 단추 배치 설정을 넣는다.
const NAMES = {
  ps: { ok: '✕', skid: '✕', long: '□', hop: '○', view: 'R3', look: '오른쪽 스틱', wheelie: 'L1', back: '↓', hands: '↑', pedal: 'R2', resist: 'L2', sprint: 'R1', menu: 'OPTIONS', dest: 'SHARE', mute: '△' },
  xbox: { ok: 'A', skid: 'A', long: 'X', hop: 'B', view: 'RS', look: '오른쪽 스틱', wheelie: 'LB', back: '↓', hands: '↑', pedal: 'RT', resist: 'LT', sprint: 'RB', menu: '메뉴', dest: '보기', mute: 'Y' },
};
export const padNames = (id) => NAMES[/054c|playstation|dualshock|dualsense|^wireless controller/i.test(id) ? 'ps' : 'xbox'];

const dead = (v = 0) => (Math.abs(v) < 0.18 ? 0 : (Math.sign(v) * (Math.min(1, Math.abs(v)) - 0.18)) / (1 - 0.18));

// 브라우저가 준 패드 하나를 게임 입력(drive), 눌린 메뉴 단추(down), 오른쪽 스틱(look, tilt)으로 바꾼다
export function readPad(p) {
  const on = (i) => !!p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.2);
  const [x, y] = [dead(p.axes[0]), dead(p.axes[1])];
  return {
    look: dead(p.axes[2]),
    tilt: dead(p.axes[3]),
    drive: { steer: on(14) ? -1 : on(15) ? 1 : x, pedal: on(7), resist: on(6) && (p.buttons[6].value || 1), skid: on(0), long: on(2), hop: on(1), sprint: on(5), wheelie: on(4), back: on(13), hands: on(12) },
    down: { ok: on(0), back: on(1), mute: on(3), view: on(11), tabL: on(4), tabR: on(5), menu: on(9), dest: on(8), up: on(12) || y < -0.6, down: on(13) || y > 0.6, left: on(14) || x < -0.6, right: on(15) || x > 0.6 },
  };
}
