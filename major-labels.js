// 학년도와 전형별 표기를 화면에서만 풀어 쓴다. 원본 모집단위는 대조·집계에 그대로 사용한다.
globalThis.admissionLabels = (() => {
  // 건국대 2027 모집표의 '일반 우선선발'과 '학사 우선선발' 두 열을 따로 대조.
  const konkuk = {
    general: new Set(['사회환경공학부','기계·로봇·자동차공학부','전기전자공학부','화공·생명·에너지공학부',
      '재료공학과','항공우주·모빌리티공학과','생물공학과','산업공학과','정치외교학과','경제학과',
      '행정학과','국제무역학과','응용통계학과','경영학과']),
    bachelor: new Set(['사회환경공학부','전기전자공학부','경영학과'])
  };
  const medical = new Set(['바이오로직스학과','간호학과','치위생학과','물리치료학과','방사선학과']);
  const positions = {MF:'미드필더',DF:'수비수',FW:'공격수',GK:'골키퍼'};
  function describe(school,major,year,track) {
    const tags=[];
    let name=major,detail='';
    const category=track==='일반'?'general':track==='학사'?'bachelor':track;
    if(/\(야\)/.test(name)){name=name.replaceAll('(야)','');tags.push('야간');}
    name=name.replace(/\((남|여)(?:,(MF|DF|FW|GK))?\)$/,(_,sex,position)=>{
      tags.push(sex+'자');
      if(position)tags.push(positions[position]);
      return '';
    });
    if(school==='한국공학대')name=name.replace(/_(영어|수학|포트폴리오)$/,(_,type)=>{
      tags.push(type==='포트폴리오'?type:type+' 전형');return '';
    });
    if(school==='서경대')name=name.replace(/\/(LF|VD)_/,(_,code)=>{tags.push(code);return ' · ';});
    if(school==='가천대'&&[2026,2027].includes(+year)){
      const latest=+year===2027;
      name=name.replace(latest?/[★Ⓜ❖]+$/:/\*+$/,'');
      if(medical.has(name)||(!latest&&name==='응급구조학과'))tags.push('메디컬캠퍼스(인천)');
      if(name==='간호학과'&&category!=='재외국민 및 외국인'){
        tags.push('전적대 간호학과 필수'+(latest&&!category?' (재외국민·외국인 제외)':''));
        detail='전적대학에서 간호학과를 전공한 경우에만 지원할 수 있습니다.'+
          (latest?' 재외국민 및 외국인 전형은 예외입니다.':'');
      }
      // 가천대 2027 모집요강 4쪽의 별표를 15쪽 전형별 대상과 대조. 회계세무는 일반만 해당.
      const business=name===(latest?'경영학과':'경영학전공');
      const accounting=latest&&name==='회계세무학과';
      if((business||accounting)&&(!category||category==='general'||(business&&category==='bachelor'))){
        tags.push((category?'':business?'일반·학사 ':'일반 ')+'우선선발 포함');
        detail='모집인원에 우선선발 인원이 포함됩니다. 최대 30%까지 선발하고 소수점 이하는 버립니다. 미충원 인원은 일반선발로 이월합니다.';
      }
    }
    if(+year===2027&&school==='건국대'&&konkuk[category]?.has(name)){
      tags.push('우선선발 포함');
      detail='우선선발은 모집인원에 포함되며 '+(category==='general'?'일반편입은 20%':'학사편입은 40%')+' 이내입니다. 소수점 이하는 버립니다.';
    }
    if(+year===2027&&school==='국민대'&&name.includes('미래융합전공')){
      if(name.endsWith('(Ⅰ)'))tags.push('인문계열');
      if(name.endsWith('(Ⅱ)'))tags.push('자연계열');
    }
    return {name,tags,detail};
  }
  function note(value=''){
    return (value||'').replace('★ 표시 모집단위의 상세 조건은 모집요강을 확인하세요.','')
      .replace('{물리} {생물}','물리 · 생물')
      .replace('○는 우선선발 실시 모집단위입니다. 우선선발은','우선선발 표시가 있는 모집단위에 한해 우선선발 인원은')
      .replace('○는 위탁 선발 가능을 뜻하며 정해진 인원은 모집표에 기재되지 않았습니다.','‘선발 가능’으로 표시된 위탁전형의 모집인원은 미기재입니다.');
  }
  return {describe,note};
})();
