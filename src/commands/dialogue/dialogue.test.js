// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { MARK, buildHtml, findAllDialogues, findDialogue, firstEmoji, glyphCount, matchMembers, parseDialogue, photoCell, readPhotos } from './dialogue.js';

/** @returns {import('./dialogue.js').Line} */
const line = (over) => ({ id: '', emoji: '👯', name: '페코라', text: '안녕', ...over });

let root;
beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  root = document.getElementById('root');
});

/** 대화문을 본문에 넣고 그 표를 돌려준다 */
function mount(lines) {
  root.insertAdjacentHTML('beforeend', buildHtml(lines));
  return /** @type {HTMLTableElement} */ (root.lastElementChild);
}

describe('glyphCount', () => {
  it('ZWJ 이모지는 한 글자로 센다', () => {
    expect(glyphCount('👯')).toBe(1);
    expect(glyphCount('👨‍👩‍👧')).toBe(1);
    expect(glyphCount('👯🔥')).toBe(2);
    expect(glyphCount('')).toBe(0);
  });
});

describe('firstEmoji', () => {
  it('글자 사이의 첫 이모지 하나만 (ZWJ·국기·키캡도 한 개)', () => {
    expect(firstEmoji('🐰')).toBe('🐰');
    expect(firstEmoji('토끼 🐰🔥')).toBe('🐰');
    expect(firstEmoji('🧑‍💼 매니저')).toBe('🧑‍💼');
    expect(firstEmoji('🇯🇵')).toBe('🇯🇵');
    expect(firstEmoji('1️⃣')).toBe('1️⃣');
    expect(firstEmoji('❤️')).toBe('❤️');
  });

  it('이모지가 없으면 빈 글자', () => {
    expect(firstEmoji('페코라')).toBe('');
    expect(firstEmoji('-g 123 #')).toBe('');
    expect(firstEmoji('')).toBe('');
  });
});

describe('buildHtml → parseDialogue', () => {
  it('만든 대화문을 그대로 다시 읽는다', () => {
    const lines = [
      line({ id: 'usada-pekora', name: '페코라', text: '안녕하세요\n페코' }),
      line({ id: 'houshou-marine', emoji: '🏴‍☠️', name: '선장', text: '아호이' }),
    ];
    expect(parseDialogue(mount(lines))).toEqual(lines);
  });

  it('HTML 특수 문자를 이스케이프하고 그대로 읽는다', () => {
    const lines = [line({ name: '<b>&"이름"', text: '<script>alert(1)</script> & "인용"' })];
    const table = mount(lines);
    expect(table.querySelector('b, script')).toBeNull();
    expect(parseDialogue(table)).toEqual(lines);
  });

  it('형식이 틀린 아이디는 넣지 않는다', () => {
    const [parsed] = parseDialogue(mount([line({ id: 'Bad_ID' })]));
    expect(parsed.id).toBe('');
  });

  it('아이디와 표시는 보이는 이름에 섞이지 않는다', () => {
    const table = mount([line({ id: 'usada-pekora', name: '페코라' })]);
    const name = table.querySelector('td:last-child span').textContent;
    expect(name.startsWith(`페코라${MARK}`)).toBe(true);
    expect(parseDialogue(table)[0].name).toBe('페코라');
  });

  it('기타 화자 줄은 표시를 붙여 다시 기타 화자로 읽는다', () => {
    const lines = [line({ id: 'usada-pekora' }), line({ other: true, emoji: '🧑‍💼', name: '매니저', text: '2시간만' })];
    expect(parseDialogue(mount(lines))).toEqual(lines);
  });

  it('기타 화자 줄에 아이디가 있어도 넣지 않는다', () => {
    const [parsed] = parseDialogue(mount([line({ id: 'usada-pekora', other: true })]));
    expect(parsed).toMatchObject({ id: '', other: true });
  });

  it('이모지가 2·3개면 정사각형 안에 왼쪽 아래 → 오른쪽 위 대각선으로 (위 줄부터)', () => {
    const table = mount([line({ emoji: '👯' }), line({ emoji: '👯🔥' }), line({ emoji: '💬🔁💙' }), line({ emoji: '👨‍👩‍👧' })]);
    const lines = (tr) => Array.from(tr.cells[0].querySelectorAll('span span'), (s) => [s.textContent, s.style.textAlign]);
    expect(lines(table.rows[0])).toEqual([]);
    expect(lines(table.rows[1])).toEqual([['🔥', 'right'], ['👯', 'left']]);
    expect(lines(table.rows[2])).toEqual([['💙', 'right'], ['🔁', 'center'], ['💬', 'left']]);
    expect(lines(table.rows[3])).toEqual([]); // ZWJ 이모지는 하나
    expect(table.rows[0].cells[0].style.fontSize).toBe('28px');
  });

  it('대각선으로 놓은 이모지를 원래 순서로 다시 읽는다', () => {
    const lines = [line({ emoji: '👯🔥' }), line({ emoji: '💬🔁💙' }), line({ emoji: '🐾🩵' })];
    expect(parseDialogue(mount(lines)).map((l) => l.emoji)).toEqual(['👯🔥', '💬🔁💙', '🐾🩵']);
  });

  it('이모지가 넷 이상이면 작은 글자로 한 줄에', () => {
    const table = mount([line({ emoji: '🍎🍊🍋🍇' })]);
    expect(table.rows[0].cells[0].style.fontSize).toBe('18px');
    expect(parseDialogue(table)[0].emoji).toBe('🍎🍊🍋🍇');
  });

  it('예전 대화문(이모지를 한 줄에 둔 칸)도 그대로 읽는다', () => {
    root.innerHTML = buildHtml([line()]).replace('>👯<', '>👯🔥<');
    expect(parseDialogue(root.querySelector('table'))[0].emoji).toBe('👯🔥');
  });

  it('사진이 있으면 이모지 대신 사진 칸', () => {
    const table = mount([line({ id: 'usada-pekora', photo: 'https://ac.namu.la/a.png?expires=1&key=x' })]);
    const img = table.rows[0].cells[0].querySelector('img');
    expect(img.getAttribute('src')).toBe('https://ac.namu.la/a.png?expires=1&key=x');
    expect(img.alt).toBe('');
    expect(parseDialogue(table)[0]).toEqual({ id: 'usada-pekora', emoji: '', name: '페코라', text: '안녕' });
  });
});

describe('parseDialogue: 에디터·사이트가 바꾼 표', () => {
  it('twemoji 이미지는 alt로 읽는다', () => {
    const table = mount([line({ text: '좋아 🔥' })]);
    table.rows[0].cells[0].innerHTML = '<img alt="👯" src="https://twemoji/1f46f.svg">';
    const bubble = table.rows[0].cells[1].querySelectorAll('span')[1];
    bubble.innerHTML = '좋아 <img alt="🔥" src="https://twemoji/1f525.svg">';
    expect(parseDialogue(table)[0]).toMatchObject({ emoji: '👯', text: '좋아 🔥' });
  });

  it('끝의 빈 줄과 줄 없는 공백(nbsp)을 정리한다', () => {
    const table = mount([line()]);
    const bubble = table.rows[0].cells[1].querySelectorAll('span')[1];
    bubble.innerHTML = '첫&nbsp;줄<br>둘째 줄<br><br>';
    expect(parseDialogue(table)[0].text).toBe('첫 줄\n둘째 줄');
  });

  it('말풍선 배경이 지워졌으면 이름 뒤의 span을 말풍선으로 본다', () => {
    const table = mount([line({ text: '대사' })]);
    table.rows[0].cells[1].querySelectorAll('span')[1].removeAttribute('style');
    expect(parseDialogue(table)[0].text).toBe('대사');
  });

  it('말풍선이 없으면 빈 대사', () => {
    const table = mount([line()]);
    table.rows[0].cells[1].querySelectorAll('span')[1].remove();
    expect(parseDialogue(table)[0].text).toBe('');
  });
});

describe('대화문 알아보기', () => {
  it('본문 순서대로 대화문 표만 찾는다', () => {
    const a = mount([line({ name: 'A' })]);
    root.insertAdjacentHTML('beforeend', '<table><tbody><tr><td>보통 표</td><td>2</td></tr></tbody></table>');
    const b = mount([line({ name: 'B' })]);
    expect(findAllDialogues(root)).toEqual([a, b]);
  });

  it('에디터가 border-spacing을 다시 적어도 알아본다', () => {
    const table = mount([line()]);
    table.style.borderSpacing = '0px 6px';
    expect(findAllDialogues(root)).toEqual([table]);
  });

  it('표시 글자가 없으면 대화문이 아니다', () => {
    const table = mount([line()]);
    table.querySelector('td:last-child span').textContent = '페코라';
    expect(findAllDialogues(root)).toEqual([]);
  });

  it('칸이 둘이 아닌 행이 있으면 대화문이 아니다', () => {
    const table = mount([line()]);
    table.rows[0].insertCell();
    expect(findAllDialogues(root)).toEqual([]);
  });

  it('줄 간격이 다르면 대화문이 아니다', () => {
    const table = mount([line()]);
    table.style.borderSpacing = '0px 2px';
    expect(findAllDialogues(root)).toEqual([]);
  });
});

describe('findDialogue', () => {
  it('안쪽 글자 노드에서 대화문 표를 찾는다', () => {
    const table = mount([line({ text: '대사' })]);
    const text = table.rows[0].cells[1].querySelectorAll('span')[1].firstChild;
    expect(text.nodeType).toBe(Node.TEXT_NODE);
    expect(findDialogue(text, root)).toBe(table);
  });

  it('대화문 밖이면 null', () => {
    mount([line()]);
    root.insertAdjacentHTML('beforeend', '<p>본문</p>');
    expect(findDialogue(root.lastElementChild, root)).toBeNull();
    expect(findDialogue(null, root)).toBeNull();
  });

  // 대화문 안에 보통 표가 든 경우는 확인하지 않는다: happy-dom은 중첩 표의 행·칸까지 rows·cells에 넣어 브라우저와 다르다

  it('root 밖의 대화문은 찾지 않는다', () => {
    const table = mount([line()]);
    const inner = document.createElement('div');
    table.rows[0].cells[1].append(inner);
    expect(findDialogue(inner, inner)).toBeNull();
  });
});

describe('readPhotos', () => {
  it('멤버 아이디마다 먼저 나온 사진 주소', () => {
    mount([line({ id: 'usada-pekora', photo: 'https://ac.namu.la/1.png' }), line({ id: 'houshou-marine', photo: '//ac.namu.la/2.png' })]);
    mount([line({ id: 'usada-pekora', photo: 'https://ac.namu.la/3.png' })]);
    expect(Object.fromEntries(readPhotos(root))).toEqual({
      'usada-pekora': 'https://ac.namu.la/1.png',
      'houshou-marine': '//ac.namu.la/2.png',
    });
  });

  it('올리는 중인 이미지(blob:)·twemoji 이미지·아이디 없는 줄은 건너뛴다', () => {
    const table = mount([
      line({ id: 'usada-pekora', photo: 'blob:https://arca.live/x' }),
      line({ id: 'houshou-marine' }),
      line({ id: '', photo: 'https://ac.namu.la/1.png' }),
    ]);
    table.rows[1].cells[0].innerHTML = '<img alt="🏴‍☠️" src="https://twemoji/x.svg">';
    expect(readPhotos(root).size).toBe(0);
  });
});

describe('기타 화자 사진', () => {
  const url = 'https://ac.namu.la/a.png?expires=1&key=x';

  it('넣은 사진을 다시 읽으면 photo가 남는다', () => {
    const lines = [line({ other: true, emoji: '🧑‍💼', name: '매니저', photo: url }), line({ other: true, name: '리스너', photo: '//ac.namu.la/b.png' })];
    expect(parseDialogue(mount(lines)).map((l) => l.photo)).toEqual([url, '//ac.namu.la/b.png']);
  });

  it('멤버 줄은 photo를 담지 않는다', () => {
    const [parsed] = parseDialogue(mount([line({ id: 'usada-pekora', photo: url })]));
    expect(parsed).not.toHaveProperty('photo');
  });

  it('blob: 주소는 담지 않는다', () => {
    const [parsed] = parseDialogue(mount([line({ other: true, photo: 'blob:https://arca.live/x' })]));
    expect(parsed).not.toHaveProperty('photo');
  });

  it('readPhotos는 기타 화자 사진을 섞지 않는다', () => {
    mount([line({ other: true, name: '매니저', photo: url }), line({ id: 'usada-pekora', photo: 'https://ac.namu.la/1.png' })]);
    expect(Object.fromEntries(readPhotos(root))).toEqual({ 'usada-pekora': 'https://ac.namu.la/1.png' });
  });
});

describe('photoCell', () => {
  it('주소를 이스케이프한다', () => {
    expect(photoCell('https://a/"onerror="x')).toContain('src="https://a/&quot;onerror=&quot;x"');
  });
});

describe('matchMembers', () => {
  const members = [
    { id: 'usada-pekora', ko: '우사다 페코라', en: 'Usada Pekora', emoji: '👯' },
    { id: 'houshou-marine', ko: '호쇼 마린', en: '', emoji: '' },
    { id: 'dup-a', ko: '같은이름', emoji: '🅰️' },
    { id: 'dup-b', ko: '같은이름', emoji: '🅱️' },
    { id: '', ko: '아이디없음', emoji: '❓' },
  ];

  it('아이디로 찾아 이모지를 지금 것으로 바꾸고, 이름은 대화문 그대로 둔다', () => {
    const [l] = matchMembers([line({ id: 'usada-pekora', emoji: '🐇', name: '페코쨩' })], members);
    expect(l).toEqual(line({ id: 'usada-pekora', emoji: '👯', name: '페코쨩' }));
  });

  it('이름이 비었으면 멤버 이름으로 채운다', () => {
    expect(matchMembers([line({ id: 'usada-pekora', name: '' })], members)[0].name).toBe('우사다 페코라');
  });

  it('멤버 이모지가 없으면 대화문 이모지를 둔다', () => {
    expect(matchMembers([line({ id: 'houshou-marine', emoji: '⚓' })], members)[0].emoji).toBe('⚓');
  });

  it('아이디가 없으면 이름이 같은 멤버가 하나뿐일 때 그 멤버로 본다', () => {
    const [l] = matchMembers([line({ id: '', name: '우사다 페코라', emoji: '🐇' })], members);
    expect(l).toMatchObject({ id: 'usada-pekora', emoji: '👯' });
  });

  it('이름이 같은 멤버가 여럿이거나 아이디 없는 멤버뿐이면 그대로', () => {
    const lines = [line({ name: '같은이름' }), line({ name: '아이디없음' })];
    expect(matchMembers(lines, members)).toEqual(lines);
  });

  it('기타 화자 줄은 이름이 같은 멤버가 있어도 그대로', () => {
    const l = line({ other: true, name: '우사다 페코라', emoji: '🐇' });
    expect(matchMembers([l], members)).toEqual([l]);
  });

  it('아이디가 있는데 목록에 없으면 이름으로 찾지 않고 그대로', () => {
    const l = line({ id: 'removed-member', name: '우사다 페코라' });
    expect(matchMembers([l], members)).toEqual([l]);
  });
});
