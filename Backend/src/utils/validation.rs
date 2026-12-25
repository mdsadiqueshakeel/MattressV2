use crate::error::AppError;

pub fn normalize_full_name(raw: &str) -> Result<String, AppError> {
    let full_name = raw.trim().to_string();
    let len = full_name.chars().count();
    if !(2..=120).contains(&len) {
        return Err(AppError::BadRequest(
            "full_name must be between 2 and 120 characters".to_string(),
        ));
    }
    Ok(full_name)
}

pub fn normalize_email(raw: &str) -> Result<String, AppError> {
    let email = raw.trim().to_ascii_lowercase();
    let Some((local, domain)) = email.split_once('@') else {
        return Err(AppError::BadRequest("Invalid email address".to_string()));
    };
    if local.is_empty()
        || domain.is_empty()
        || !domain.contains('.')
        || domain.starts_with('.')
        || domain.ends_with('.')
        || email.contains(char::is_whitespace)
        || domain.contains('@')
    {
        return Err(AppError::BadRequest("Invalid email address".to_string()));
    }
    Ok(email)
}

pub fn normalize_phone(raw: &str) -> Result<String, AppError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err(AppError::BadRequest("phone is required".to_string()));
    }

    let has_plus = trimmed.starts_with('+');
    let mut digits = String::with_capacity(trimmed.len());

    for (idx, ch) in trimmed.chars().enumerate() {
        if idx == 0 && ch == '+' {
            continue;
        }
        if ch.is_ascii_digit() {
            digits.push(ch);
        } else if matches!(ch, ' ' | '-' | '(' | ')') {
            continue;
        } else {
            return Err(AppError::BadRequest(
                "phone must contain only digits and optional formatting characters".to_string(),
            ));
        }
    }

    if !(10..=15).contains(&digits.len()) {
        return Err(AppError::BadRequest(
            "phone must contain between 10 and 15 digits".to_string(),
        ));
    }

    if has_plus {
        Ok(format!("+{digits}"))
    } else {
        Ok(digits)
    }
}

pub fn validate_password(password: &str) -> Result<(), AppError> {
    if password.chars().count() < 8 {
        return Err(AppError::BadRequest(
            "password must be at least 8 characters long".to_string(),
        ));
    }
    if password.chars().count() > 128 {
        return Err(AppError::BadRequest(
            "password must not exceed 128 characters".to_string(),
        ));
    }
    Ok(())
}
