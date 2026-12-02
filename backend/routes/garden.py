from flask import Blueprint, g, jsonify, make_response, redirect, request, send_from_directory

from models.plant import Plant
from models.plant_activity import PlantActivity
from models.sensor_reading import SensorReading
from services.auth_service import login_required
from services.dashboard_service import get_dashboard_summary
from services.garden_scope import get_owned_personal_plant_or_404, get_request_user_id
from services.monitoring_service import (
    compute_plant_monitoring,
    generate_plant_recommendations,
)
from services.photo_service import (
    delete_plant_photo,
    get_signed_photo_url_for_owner,
    list_plant_photos,
    resolve_authorized_photo_target,
    save_plant_photo,
    serialize_photo_for_owner,
)
from services.plant_service import (
    complete_garden_onboarding,
    create_plant,
    delete_plant,
    list_plant_activities,
    list_plants,
    record_plant_check_in,
    update_plant,
    water_personal_plant,
)
from services.validation import ValidationError, parse_int_in_range

garden_bp = Blueprint("garden", __name__, url_prefix="/garden")


@garden_bp.get("/demo")
def get_demo_garden():
    """Public read-only view of the six shared demo plants and demo dashboard summary."""
    plants = (
        Plant.query.filter_by(is_demo=True, user_id=None)
        .order_by(Plant.id.asc())
        .all()
    )
    summary = get_dashboard_summary(user_id=None, demo_only=True)
    demo_plant_ids = [p.id for p in plants]
    recent_readings_by_plant: dict[int, list[dict]] = {pid: [] for pid in demo_plant_ids}
    if demo_plant_ids:
        readings = (
            SensorReading.query.filter(SensorReading.plant_id.in_(demo_plant_ids))
            .order_by(SensorReading.recorded_at.desc(), SensorReading.id.desc())
            .all()
        )
        for reading in readings:
            bucket = recent_readings_by_plant.setdefault(reading.plant_id, [])
            if len(bucket) < 12:
                bucket.append(reading.to_dict())

    return (
        jsonify(
            {
                "success": True,
                "is_demo": True,
                "read_only": True,
                "plants": [p.to_dict() for p in plants],
                "count": len(plants),
                "dashboard": summary,
                "monitoring_by_plant": {
                    str(p.id): compute_plant_monitoring(p) for p in plants
                },
                "recent_readings_by_plant": {
                    str(pid): rows for pid, rows in recent_readings_by_plant.items()
                },
            }
        ),
        200,
    )


@garden_bp.get("/dashboard")
@login_required
def get_personal_dashboard():
    summary = get_dashboard_summary(user_id=g.current_user.id, demo_only=False)
    return jsonify({"success": True, "is_demo": False, **summary}), 200


@garden_bp.get("/plants")
@login_required
def list_personal_plants():
    status = request.args.get("status")
    search = request.args.get("search")
    plants = list_plants(
        status=status,
        search=search,
        user_id=g.current_user.id,
        personal_only=True,
    )
    return (
        jsonify(
            {
                "success": True,
                "plants": [p.to_dict() for p in plants],
                "count": len(plants),
            }
        ),
        200,
    )


@garden_bp.post("/plants")
@login_required
def create_personal_plant():
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    plant = create_plant(payload, user_id=g.current_user.id, is_demo=False)
    return jsonify({"success": True, "plant": plant.to_dict()}), 201


@garden_bp.get("/plants/<int:plant_id>")
@login_required
def get_personal_plant(plant_id: int):
    plant = Plant.query.filter_by(
        id=plant_id,
        user_id=g.current_user.id,
        is_demo=False,
    ).first()
    if plant is None:
        raise ValidationError("Plant not found.", status_code=404)
    return jsonify({"success": True, "plant": plant.to_dict()}), 200


@garden_bp.route("/plants/<int:plant_id>", methods=["PUT", "PATCH"])
@login_required
def update_personal_plant(plant_id: int):
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    plant = update_plant(
        plant_id,
        payload,
        user_id=g.current_user.id,
        personal_only=True,
    )
    return jsonify({"success": True, "plant": plant.to_dict()}), 200


@garden_bp.delete("/plants/<int:plant_id>")
@login_required
def delete_personal_plant(plant_id: int):
    deleted_id = delete_plant(
        plant_id,
        user_id=g.current_user.id,
        personal_only=True,
    )
    return (
        jsonify(
            {
                "success": True,
                "message": f"Plant {deleted_id} deleted successfully.",
                "deleted_id": deleted_id,
            }
        ),
        200,
    )


@garden_bp.post("/onboarding")
@login_required
def onboard_personal_garden():
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    choice, plants = complete_garden_onboarding(g.current_user, payload)
    status_code = 201 if choice == "starter" else 200
    return (
        jsonify(
            {
                "success": True,
                "choice": choice,
                "user": g.current_user.to_dict(),
                "plants": [p.to_dict() for p in plants],
                "count": len(plants),
            }
        ),
        status_code,
    )


@garden_bp.post("/plants/<int:plant_id>/water")
@login_required
def water_plant(plant_id: int):
    raw_body = request.get_data(as_text=True)
    if raw_body and raw_body.strip():
        payload = request.get_json(silent=True)
        if payload is None:
            raise ValidationError("Request body must be valid JSON.")
    else:
        payload = {}

    action, plant = water_personal_plant(plant_id, g.current_user.id, payload)
    return (
        jsonify(
            {
                "success": True,
                "plant": plant.to_dict(),
                "care_action": action.to_dict(),
            }
        ),
        200,
    )


@garden_bp.post("/plants/<int:plant_id>/check-in")
@login_required
def check_in_plant(plant_id: int):
    payload = request.get_json(silent=True)
    if payload is None:
        raise ValidationError("Request body must be valid JSON.")
    activity, plant = record_plant_check_in(plant_id, g.current_user.id, payload)
    monitoring_payload = generate_plant_recommendations(plant)
    return (
        jsonify(
            {
                "success": True,
                "plant": plant.to_dict(),
                "activity": activity.to_dict(),
                **monitoring_payload,
            }
        ),
        201,
    )


@garden_bp.get("/plants/<int:plant_id>/activities")
@login_required
def get_plant_activities_route(plant_id: int):
    raw_limit = request.args.get("limit")
    limit = (
        parse_int_in_range(raw_limit, "limit", minimum=1, maximum=200)
        if raw_limit is not None
        else 50
    )
    activities = list_plant_activities(plant_id, g.current_user.id, limit=limit)
    return (
        jsonify(
            {
                "success": True,
                "plant_id": plant_id,
                "activities": [a.to_dict() for a in activities],
                "count": len(activities),
            }
        ),
        200,
    )


@garden_bp.get("/plants/<int:plant_id>/monitoring")
@login_required
def get_plant_monitoring_route(plant_id: int):
    plant = get_owned_personal_plant_or_404(plant_id, g.current_user.id)
    monitoring_payload = generate_plant_recommendations(plant)
    photos = list_plant_photos(plant_id, g.current_user.id)
    activities = list_plant_activities(plant_id, g.current_user.id, limit=50)
    return (
        jsonify(
            {
                "success": True,
                "plant": plant.to_dict(),
                **monitoring_payload,
                "photos": [serialize_photo_for_owner(p) for p in photos],
                "activities": [a.to_dict() for a in activities],
            }
        ),
        200,
    )


@garden_bp.get("/monitoring")
@login_required
def get_garden_monitoring_route():
    plants = list_plants(user_id=g.current_user.id, personal_only=True)
    items = []
    overdue_checks = []
    upcoming_checks = []
    for plant in plants:
        summary = compute_plant_monitoring(plant)
        entry = {
            "plant_id": plant.id,
            "plant_name": plant.name,
            "photo_url": plant.photo_url,
            "environment": plant.environment,
            "plant_condition": plant.plant_condition,
            **summary,
        }
        items.append(entry)
        if summary["check_status"] in {"check_overdue", "check_now"}:
            overdue_checks.append(entry)
        elif summary["check_status"] == "due_soon":
            upcoming_checks.append(entry)

    recent_activities = (
        PlantActivity.query.filter_by(user_id=g.current_user.id)
        .order_by(PlantActivity.occurred_at.desc(), PlantActivity.id.desc())
        .limit(20)
        .all()
    )
    return (
        jsonify(
            {
                "success": True,
                "plants": items,
                "overdue_checks": overdue_checks,
                "upcoming_checks": upcoming_checks,
                "recent_activities": [a.to_dict() for a in recent_activities],
            }
        ),
        200,
    )


@garden_bp.post("/plants/<int:plant_id>/photos")
@login_required
def upload_plant_photo_route(plant_id: int):
    file_storage = request.files.get("file")
    caption = request.form.get("caption")
    plant_condition = request.form.get("plant_condition")
    photo, plant = save_plant_photo(
        plant_id,
        g.current_user.id,
        file_storage,
        caption=caption,
        plant_condition=plant_condition,
    )
    return (
        jsonify(
            {
                "success": True,
                "photo": serialize_photo_for_owner(photo),
                "plant": plant.to_dict(),
                "vision_analyzed": False,
            }
        ),
        201,
    )


@garden_bp.get("/plants/<int:plant_id>/photos")
@login_required
def list_plant_photos_route(plant_id: int):
    photos = list_plant_photos(plant_id, g.current_user.id)
    return (
        jsonify(
            {
                "success": True,
                "plant_id": plant_id,
                "photos": [serialize_photo_for_owner(p) for p in photos],
                "count": len(photos),
            }
        ),
        200,
    )


@garden_bp.get("/plants/<int:plant_id>/photos/<int:photo_id>/signed-url")
@login_required
def get_plant_photo_signed_url_route(plant_id: int, photo_id: int):
    signed_url, expires_in = get_signed_photo_url_for_owner(
        plant_id, photo_id, g.current_user.id
    )
    return (
        jsonify(
            {
                "success": True,
                "photo_id": photo_id,
                "signed_url": signed_url,
                "expires_in": expires_in,
            }
        ),
        200,
    )


@garden_bp.delete("/plants/<int:plant_id>/photos/<int:photo_id>")
@login_required
def delete_plant_photo_route(plant_id: int, photo_id: int):
    deleted_id = delete_plant_photo(plant_id, photo_id, g.current_user.id)
    return (
        jsonify(
            {
                "success": True,
                "deleted_id": deleted_id,
            }
        ),
        200,
    )


@garden_bp.get("/uploads/<path:filename>")
def serve_garden_upload(filename: str):
    user_id = get_request_user_id()
    upload_dir, photo, signed_url = resolve_authorized_photo_target(filename, user_id=user_id)
    if signed_url is not None:
        response = make_response(redirect(signed_url, code=302))
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response
    response = make_response(
        send_from_directory(
            str(upload_dir),
            photo.filename,
            mimetype=photo.mime_type,
            as_attachment=False,
        )
    )
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response
