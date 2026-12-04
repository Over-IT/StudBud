(function () {
    'use strict';

    const blocked = /f+u+c+k+|s+h+i+t+|b+i+t+c+h+|c+u+n+t+|n+i+g+(e+r+|a+)|f+a+g+o+t+|p+o+r+n+|h+e+i+l+h+i+t+l+e+r+|k+i+l+y+o+u+r+s+e+l+f+/;
    const blockedWord = new RegExp('(^|[^a-z])(' + ['ass', 'dick', 'cock', 'sex', 'penis', 'vagina', 'slut', 'whore', 'fag', 'kys']
        .map(word => word.split('').join('[^a-z]*')).join('|') + ')([^a-z]|$)');
    const substitutions = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '!': 'i' };

    function isBlocked(value) {
        const folded = String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
            .replace(/[01345789@$!]/g, char => substitutions[char]);
        return blocked.test(folded.replace(/[^a-z]/g, '')) || blockedWord.test(folded);
    }

    function hasPrivateInfo(value) {
        const folded = String(value || '').normalize('NFKC').toLowerCase();
        const compact = folded.replace(/[^a-z0-9]/g, '');
        return /@|\.[a-z]{2,}|(?:[ _.-]|dot)(?:com|net|org|edu|gov|mil|io|co|us|uk)(?:$|[ _.-])/.test(folded)
            || /parkwayschoolsnet|gmailcom|yahoocom|outlookcom|hotmailcom|icloudcom|aolcom|protonmailcom|protonme/.test(compact)
            || /[0-9](?:[\s_().+-]*[0-9]){6,}/.test(folded);
    }

    function assertAllowed(value, label = 'Name') {
        if (hasPrivateInfo(value)) {
            const error = new Error(`${label} may contain private information. Do not use email addresses, email domains, phone numbers, or long identifying numbers.`);
            error.code = 'PRIVATE_NAME';
            throw error;
        }
        if (isBlocked(value)) {
            const error = new Error(`${label} contains inappropriate language. Please choose a different name.`);
            error.code = 'INAPPROPRIATE_NAME';
            throw error;
        }
        return value;
    }

    window.StudBudNameModeration = Object.freeze({ isBlocked, hasPrivateInfo, assertAllowed });
})();
