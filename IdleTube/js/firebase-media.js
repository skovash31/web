/* The extra Firebase pieces Idle Tube needs. Must match the version in BirdQuestX/accounts/firebase.js. */
export { equalTo, limitToLast, orderByChild, orderByKey, query } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-database.js";
export { deleteObject, getStorage, ref as fileRef, uploadBytesResumable } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-storage.js";
