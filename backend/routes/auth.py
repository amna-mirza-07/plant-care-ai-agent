from flask import Blueprint, g, jsonify, make_response, request, session

from services.auth_service import (
    clear_session_cookie,
    ensure_session_csrf_token,
    get_authenticated_context,
    login_required,
    login_user,
    logout_current_session,
    register_user,
    update_growing_profile,
    update_user_preferences,
)
from services.validation import ValidationError

auth_bp = Blueprint("auth", __name__, url_prefix="/auth")


@auth_bp.post("/register")
def register():
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")

    user, csrf_token = register_user(payload)
    return (
        jsonify(
            {
                "success": True,
                "user": user.to_dict(),
                "csrf_token": csrf_token,
            }
        ),
        201,
    )


@auth_bp.post("/login")
def login():
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")

    user, csrf_token = login_user(payload)
    return (
        jsonify(
            {
                "success": True,
                "user": user.to_dict(),
                "csrf_token": csrf_token,
            }
        ),
        200,
    )


@auth_bp.post("/logout")
@login_required
def logout():
    logout_current_session()
    response = make_response(
        jsonify({"success": True, "message": "Logged out successfully."}),
        200,
    )
    return clear_session_cookie(response)


@auth_bp.get("/me")
@login_required
def me():
    return (
        jsonify(
            {
                "success": True,
                "user": g.current_user.to_dict(),
                "csrf_token": session.get("csrf_token"),
            }
        ),
        200,
    )


@auth_bp.get("/csrf")
def csrf():
    context = get_authenticated_context()
    token = ensure_session_csrf_token()
    return (
        jsonify(
            {
                "success": True,
                "authenticated": context is not None,
                "csrf_token": token,
            }
        ),
        200,
    )


@auth_bp.put("/growing-profile")
@login_required
def put_growing_profile():
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    user = update_growing_profile(g.current_user, payload)
    return jsonify({"success": True, "user": user.to_dict()}), 200


@auth_bp.patch("/preferences")
@login_required
def patch_preferences():
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    user = update_user_preferences(g.current_user, payload)
    return jsonify({"success": True, "user": user.to_dict()}), 200
