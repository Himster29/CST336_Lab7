// Toggle password visibility on the login page
document.addEventListener("DOMContentLoaded", () => {
    const eyeIcon = document.querySelector("#eyeIcon");
    const pwd = document.querySelector("#pwd");

    if (!eyeIcon || !pwd) return; // safety check

    eyeIcon.addEventListener("click", () => {
        const isHidden = pwd.type === "password";

        // Toggle the input type correctly
        pwd.type = isHidden ? "text" : "password";

        // Swap Bootstrap Icons
        eyeIcon.classList.toggle("bi-eye", !isHidden);
        eyeIcon.classList.toggle("bi-eye-slash", isHidden);
    });
});
