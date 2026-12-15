
document.addEventListener("DOMContentLoaded", () => {
    const htmlFileInput = document.getElementById("ttsHtmlFile");
    const jsonFileInput = document.getElementById("ttsJsonFile");
    const exportButton = document.getElementById("ttsExportButton");
    const status = document.getElementById("ttsExportStatus");

    exportButton.addEventListener("click", async () => {
        const jsonFile = jsonFileInput.files[0];
        const htmlFile = htmlFileInput.files[0];

        let convertedText = "";
        let fileName = "tts_text";

        try {
            // 1. JSON 우선 처리
            if (jsonFile) {
                status.textContent = "JSON 파일 변환 중...";

                const jsonText = await jsonFile.text();
                const jsonData = JSON.parse(jsonText);

                convertedText = convertJsonToTTS(jsonData);

                fileName = jsonFile.name.replace(/\.json$/i, "");
            }

            // 2. JSON이 없으면 HTML 처리
            else if (htmlFile) {
                status.textContent = "HTML 파일 변환 중...";

                const htmlText = await htmlFile.text();

                convertedText = convertHtmlToTTS(htmlText);

                fileName = htmlFile.name.replace(/\.html?$/i, "");
            }

            // 3. 파일을 선택하지 않은 경우
            else {
                status.textContent = "HTML 또는 JSON 파일을 선택해주세요.";
                return;
            }

            // 4. 변환 결과 확인
            if (!convertedText || !convertedText.trim()) {
                status.textContent = "추출할 텍스트가 없습니다.";
                return;
            }

            // 5. TXT 다운로드
            downloadText(convertedText, `${fileName}_TTS.txt`);

            status.textContent = "TTS용 텍스트 파일을 저장했습니다.";

        } catch (error) {
            console.error(error);
            status.textContent = "파일 변환 중 오류가 발생했습니다.";
        }
    });
});



/**
 * JSON → TTS 텍스트 변환
 */
function convertJsonToTTS(jsonData) {
    if (!jsonData.messages || !Array.isArray(jsonData.messages)) {
        throw new Error("JSON에 messages 배열이 없습니다.");
    }

    const result = [];

    jsonData.messages.forEach(message => {
        const parts = [];

        // 1. 일반 대사 추출
        if (typeof message.text === "string") {
            const dialogue = cleanTTSLine(message.text);

            if (dialogue) {
                parts.push(dialogue);
            }
        }

        // 2. 주사위 판정 결과 추출
        const rollResult = message.extend?.roll?.result;

        if (typeof rollResult === "string" && rollResult.trim()) {
            const formattedRoll = formatRollResult(rollResult);

            if (formattedRoll) {
                parts.push(formattedRoll);
            }
        }

        // 3. 일반 대사와 주사위 결과 결합
        const messageText = parts.join(". ").trim();

        if (messageText) {
            result.push(messageText);
        }
    });

    // 메시지 사이에 빈 줄 추가
    return result.join("\n\n");
}


/**
 * 일반 대사 정리
 */
function cleanTTSLine(text) {
    return text
        .replace(/\r\n?/g, "\n")
        .split("\n")
        .map(line => line.trim())
        .filter(line => {
            if (!line) return false;

            // 날짜만 있는 줄 제거
            if (/^\d{4}[.년/-]\s*\d{1,2}[.월/-]\s*\d{1,2}일?$/.test(line)) {
                return false;
            }

            return true;
        })
        .join("\n")
        .trim();
}


/**
 * 주사위 결과 정리
 */
function formatRollResult(rollResult) {
    let text = rollResult.trim();

    // 전각 부등호를 일반 부등호로 변경
    text = text.replace(/＞/g, ">");

    // 주사위 결과 구분 기호를 쉼표로 변경
    text = text.replace(/\s*>\s*/g, ", ");

    // [0] 같은 보너스/페널티 주사위 표기 정리
    text = text.replace(/\[(\d+)\]/g, "$1");

    // 연속 공백 정리
    text = text.replace(/\s+/g, " ");

    // 쉼표 앞뒤 공백 정리
    text = text.replace(/\s*,\s*/g, ", ");

    // 마지막 구두점 정리
    text = text.replace(/[,. ]+$/, "");

    return text;
}


/**
 * HTML → TTS 텍스트 변환
 */
function convertHtmlToTTS(html) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const messages = doc.querySelectorAll(".message");
    const result = [];

    messages.forEach(message => {
        // 시스템 메시지 제외
        if (message.classList.contains("system")) {
            return;
        }

        // 주사위 판정이 포함된 메시지 제외
        if (message.querySelector(".roll-result")) {
            return;
        }

        const textElement = message.querySelector(".message-text");

        if (!textElement) {
            return;
        }

        // 대사 영역 복사
        const clone = textElement.cloneNode(true);

        // 이름, 채널, 시간 및 기타 요소 제거
        clone.querySelectorAll(`
            .channel-label,
            .edited,
            time,
            script,
            style,
            .roll-result
        `).forEach(element => element.remove());

        // br 태그 줄바꿈 처리
        clone.querySelectorAll("br").forEach(element => {
            element.replaceWith("\n");
        });

        // 블록 요소 줄바꿈 처리
        clone.querySelectorAll("p, div, li, blockquote").forEach(element => {
            element.insertAdjacentText("beforebegin", "\n");
            element.insertAdjacentText("afterend", "\n");
        });

        let text = clone.textContent || "";

        // 공백 정리
        text = text
            .replace(/\r\n?/g, "\n")
            .replace(/[ \t]+/g, " ")
            .replace(/ *\n */g, "\n")
            .replace(/\n{3,}/g, "\n\n")
            .trim();

        if (!text) {
            return;
        }

        // 장식용 구분선 및 날짜 제거
        const lines = text.split("\n");

        const filteredLines = lines.filter(line => {
            const trimmed = line.trim();

            if (!trimmed) {
                return true;
            }

            // 날짜만 있는 줄
            if (/^\d{4}[.년/-]\s*\d{1,2}[.월/-]\s*\d{1,2}일?$/.test(trimmed)) {
                return false;
            }

            return true;
        });

        text = filteredLines.join("\n").trim();

        if (text) {
            result.push(text);
        }
    });

    return result.join("\n\n");
}


/**
 * TXT 파일 다운로드
 */
function downloadText(text, filename) {
    const blob = new Blob(
        ["\uFEFF", text],
        { type: "text/plain;charset=utf-8" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);
    link.click();

    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}
