# KORSSD V1.8 1~2단계 개발 통합 (공개 시연만)
기존 main의 V1.7 index.html, app.js, style.css, v1.6.html은 그대로 유지. V1.8은 별도 /v18/ 경로와 IndexedDB 보관함. 이 브랜치는 운영 배포를 승인하거나 실행하지 않는다. 가상 자료만 사용하며 개인정보·회사 원본·실제 백업·인증정보를 GitHub에 올리지 않는다.

## 실행
저장소 루트에서 Python 3.12로:
- python v18/build.py
- python v18/server.py
- PC에서 http://127.0.0.1:8780/v18/ 열기 (다른 KORSSD 8765와 별도). 현존 V1.7은 같은 로컬 서버의 / 경로에서 확인 가능. 로컬 서버는 루프백 전용; 콘솔의 임시 관리자 토큰은 합성 시연에서만 사용.

구버전 저장소는 origin(프로토콜/호스트/포트) 및 브라우저 프로필로 구분된다. 실제 기존 공개 주소의 기록은 같은 주소에서 별도 V1.8 경로가 나중에 배포된 후 승계할 수 있다. 지금 로컬에서는 동일 origin 합성값 시험만 해당한다. 다른 origin의 자료는 기존 V1.7 전체 백업을 사용자 기기에 저장한 후 V1.8 보관함에서 추가 복원한다. 파일을 외부로 전송하지 않는다.
- 구버전 원데이터 키 korssd16demo / korssd17demo를 읽기 전용으로 보관함에 복사. 입력 스키마를 검증하고 각 사업의 내용·활동·진도·성찰·응답·기존 시각을 보존. 완전 동일한 기록은 중복 방지하되 같은 보관함의 복수 사업은 유지. 오류가 난 원본은 그대로 보존하고 오류 표시.
- V1.8의 IndexedDB 읽기/쓰기 트랜잭션 안에서 보관함 revision을 비교/업데이트. 동시 탭 수정 충돌은 실패로 표시하고 오래된 수정이 다른 탭 데이터를 덮지 않게 함. 실패한 현재 입력은 별도 JSON으로 저장 가능. 새로고침 전 백업해서 추가 복원.
- 백업은 V1.8 JSON 전체 저장. 복원은 검증 후 합치며 기존 내용 교체·삭제 금지. 동일 ID에 내용 충돌 시 별도 복원본으로 보존. 잘못된 스키마는 원본 보존 후 거부.
- 로컬 API의 동일 기기/사업/리비전 중복 재전송은 idempotent, 이전 또는 같은 revision을 다른 자료로 보내면 409. 두 기기별 집계는 로컬 합성 실증용. 실제 학생 응답 자격·정식 서버 TLS/인증, 오프라인 앱 캐시 및 장기 운영 복구, 실기기 검증은 후속 단계.
- SQLite 백업/복원은 서버 종료 후 또는 백업 API가 지원하는 일관된 복사에서 새 파일로 실행: python v18/db_backup.py backup v18/demo.sqlite new-backup.sqlite / python v18/db_backup.py restore new-backup.sqlite new-restored.sqlite. 기존 파일을 절대 덮어쓰지 않으며 복원본으로 전환하기 전 새 파일의 검증·승인을 별도로 수행한다.

## 테스트
npm ci / node --test v18/tests/storage.test.mjs v18/tests/idb.test.mjs / python v18/tests/server_test.py
실제 Chromium 실행: npx playwright install chromium / node v18/tests/browser.cjs.
별도 브랜치의 GitHub Actions는 테스트 전용이며 배포 권한 없음.
이 단계의 실제 브라우저 테스트 결과는 Actions 실행 로그 또는 개발 검증 기록 확인 후 판단. 복원이 분리된 기기에서 동작하는지, 구버전 실사용 자료 복구, 현실 모바일 및 외부 HTTPS 운영 등은 아직 미검증.
