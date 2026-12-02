/**
 * 멤버 검색 결과(search.js)를 명령어 엔진의 후보(Candidate)로 바꾼다. 명령어의 suggest에서 쓴다.
 *
 * @typedef {object} MemberCandidateOptions
 * @property {(member: import('./data.js').Member) => string} [glyph]  그릴 이모지 (기본: 멤버 이모지)
 * @property {(member: import('./data.js').Member) => string} [photo]  그릴 프로필 사진 주소. 있으면 이모지 대신 사진을 그린다
 * @property {(member: import('./data.js').Member) => string} [detail] 이름 오른쪽 설명
 * @property {(member: import('./data.js').Member) => unknown} [value]  고르면 돌려줄 값 (기본: 멤버)
 * @property {(member: import('./data.js').Member) => import('arca-command-client').Candidate[] | undefined} [options]
 *   두 번째 단계 후보 (예: 계정이 여럿인 멤버의 계정 목록)
 */

/**
 * @param {import('./search.js').SearchResult} r
 * @param {MemberCandidateOptions} [opts]
 * @returns {import('arca-command-client').Candidate}
 */
export function memberCandidate(r, opts = {}) {
  const m = r.item;
  return {
    label: r.name,
    title: r.label,
    chip: r.chip,
    hit: r.hit,
    ...memberLook(m, opts),
    detail: opts.detail?.(m),
    value: opts.value ? opts.value(m) : m,
    options: opts.options?.(m),
  };
}

/**
 * 후보의 이미지 (이모지, 사진이 있으면 사진)
 * @param {import('./data.js').Member} m @param {MemberCandidateOptions} [opts]
 */
export function memberLook(m, { glyph = (x) => x.emoji, photo } = {}) {
  const url = photo?.(m);
  // 사진은 주소를 picture로 넘기고, 명령어 정의의 picture(loadPhoto)가 이미지를 준다
  return { glyph: glyph(m), picture: url || undefined };
}

/**
 * 그룹으로 나눈 검색 대상(search.js의 groupItems)을 그리드용 그룹 후보로
 * @param {import('./search.js').ResultGroup[]} groups @param {MemberCandidateOptions} [opts]
 * @returns {{ groups: { name: string, candidates: import('arca-command-client').Candidate[] }[] }}
 */
export function memberGroups(groups, opts) {
  return { groups: groups.map((g) => ({ name: g.name, candidates: g.results.map((r) => memberCandidate(r, opts)) })) };
}
