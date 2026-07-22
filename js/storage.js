/* ==========================================================================
   Storage Manager & File Exporter
   ========================================================================== */

const STORAGE_KEY = 'khmer_speech_to_text_history';

class StorageManager {
    // Fetch all items from LocalStorage
    static getHistory() {
        try {
            const data = localStorage.getItem(STORAGE_KEY);
            return data ? JSON.parse(data) : [];
        } catch (e) {
            console.error('Error reading history from localStorage', e);
            return [];
        }
    }

    // Save a new record
    static saveRecord(record) {
        const history = this.getHistory();
        const newRecord = {
            id: 'rec_' + Date.now(),
            timestamp: new Date().toISOString(),
            formattedDate: new Date().toLocaleString('km-KH', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            }),
            duration: record.duration || '00:00',
            text: record.text,
            language: record.language || 'km-KH',
            wordCount: record.wordCount || 0,
            charCount: record.charCount || 0
        };

        history.unshift(newRecord); // add to top
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
            return newRecord;
        } catch (e) {
            console.error('Error saving history to localStorage', e);
            return null;
        }
    }

    // Delete item by ID
    static deleteRecord(id) {
        let history = this.getHistory();
        history = history.filter(item => item.id !== id);
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
            return true;
        } catch (e) {
            console.error('Error deleting record from localStorage', e);
            return false;
        }
    }

    // Clear all history
    static clearAll() {
        try {
            localStorage.removeItem(STORAGE_KEY);
            return true;
        } catch (e) {
            return false;
        }
    }
}

class Exporter {
    // Download raw text file (.txt)
    static downloadTxt(text, filename = 'speech-transcript.txt') {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        this.triggerDownload(blob, filename);
    }

    // Download JSON file (.json)
    static downloadJson(data, filename = 'speech-transcript.json') {
        const jsonStr = JSON.stringify(data, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
        this.triggerDownload(blob, filename);
    }

    // Download Word document (.doc)
    static downloadDoc(text, filename = 'speech-transcript.doc') {
        const header = "<html xmlns:o='urn:schemas-microsoft-com:office:office' "+
            "xmlns:w='urn:schemas-microsoft-com:office:word' "+
            "xmlns='http://www.w3.org/TR/REC-html40'>"+
            "<head><meta charset='utf-8'><title>Export Document</title></head><body>";
        const footer = "</body></html>";
        const htmlContent = header + "<div>" + text.replace(/\n/g, "<br>") + "</div>" + footer;

        const blob = new Blob(['\ufeff' + htmlContent], {
            type: 'application/msword'
        });
        this.triggerDownload(blob, filename);
    }

    // Helper trigger download link
    static triggerDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 100);
    }
}
