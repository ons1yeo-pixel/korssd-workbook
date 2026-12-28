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

## 3단계: 제작자 양식 및 사업별 독립 페이지
로컬 서버를 실행하고 /v18/creator.html에서 가상 사업코드, 사업명·유형·연도·인원/가족 수, 기간, 목표, 안전·일정, 사전학습·현장탐구·성찰 3개 활동을 작성한다. 가상자료 확인 체크를 하고 콘솔의 임시 로컬 관리자 토큰을 입력한 뒤 생성한다. 서버가 JSON을 다시 검증하고 별도 runtime/projects 폴더에 index.html 및 project.json을 함께 생성하며, 생성된 주소를 조회 확인하고 QR PNG를 제공한다. 같은 코드 또는 기본 germany 시연사업 덮어쓰기 금지. 생성된 사업은 서버 재시작 후에도 유지. 런타임 폴더는 Git에서 제외하고 생성 API에 접근통제 적용. 다른 사업은 독립 주소와 독립 저장 기록을 사용한다. JSON은 기기에서 다운로드/재편집·새 코드 생성에 사용한다. 기존 운영사업의 내용 개정/승계 정책은 후속 단계이며 생성본 덮어쓰기를 허용하지 않는다.

정적 GitHub Pages에서는 서버 API가 없으므로 제작자의 양식/JSON 내보내기만 가능하고, 승인된 합성 JSON 정의를 project-definitions에 두고 python v18/build.py로 정적 페이지를 사전 생성한다. 운영 페이지 자동배포 및 공용 HTTPS 주소는 아직 미구현으로 취급한다. QR은 생성된 로컬 개발 주소를 정확히 담지만 다른 휴대폰에서 127.0.0.1 주소로 접속할 수 없다. 현재 단계에서는 외부 배포하지 않는다. 실제 QR 배포·정식 관리자 인증·TLS는 후속 검증 후 승인한다.

추가 시험: python v18/tests/creator_test.py (실제 HTTP·생성·검증·중복·재시작·사업별 통계), node v18/tests/creator.cjs (실제 Chromium 양식 입력 및 JSON 다운/가져오기, QR PNG 디코딩, 모바일 폭, 독립 기록). Actions는 테스트 전용.
